package com.demo.upimesh.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/** Optional ML assessment. Deterministic checks remain authoritative; outages fail open. */
@Service
public class MlRiskClient {
    private static final Logger log = LoggerFactory.getLogger(MlRiskClient.class);
    private final ObjectMapper mapper;
    private final HttpClient client = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofMillis(800))
            .build();

    @Value("${offset.ml.enabled:false}") private boolean enabled;
    @Value("${offset.ml.base-url:http://localhost:8000}") private String baseUrl;

    public MlRiskClient(ObjectMapper mapper) { this.mapper = mapper; }

    public Map<String, Object> health() {
        if (!enabled) return Map.of("enabled", false, "available", false, "status", "disabled");
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl.replaceAll("/$", "") + "/health"))
                    .timeout(Duration.ofMillis(1200)).GET().build();
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            JsonNode body = mapper.readTree(response.body());
            boolean loaded = response.statusCode() == 200 && body.path("model_loaded").asBoolean(false);
            return Map.of("enabled", true, "available", response.statusCode() == 200,
                    "modelLoaded", loaded, "status", body.path("status").asText("unknown"));
        } catch (Exception ex) {
            return Map.of("enabled", true, "available", false, "modelLoaded", false, "status", "unreachable");
        }
    }

    public Assessment assess(String sender, String receiver, BigDecimal amount, Instant createdAt,
                             BigDecimal senderBalance, long walletVersion, String txId, String nonce) {
        if (!enabled) return new Assessment("DISABLED", null, "NOT_RUN", "ML assessment disabled");
        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("sender_vpa", sender);
            payload.put("receiver_vpa", receiver);
            payload.put("amount", amount);
            payload.put("signed_at_ms", createdAt.toEpochMilli());
            payload.put("server_balance", senderBalance);
            payload.put("server_version", walletVersion);
            payload.put("packet_hash", "sync_" + txId);
            payload.put("nonce", nonce);
            HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl.replaceAll("/$", "") + "/v1/assess"))
                    .timeout(Duration.ofMillis(1200)).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload))).build();
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() / 100 != 2) {
                throw new IllegalStateException("ML service HTTP " + response.statusCode() + ": " +
                        validationSummary(response.body()));
            }
            JsonNode body = mapper.readTree(response.body());
            String action = body.path("action").asText("UNAVAILABLE").toUpperCase(java.util.Locale.ROOT);
            if (!action.equals("ACCEPT") && !action.equals("FLAG") && !action.equals("REJECT")) {
                throw new IllegalStateException("ML service returned an unknown action");
            }
            return new Assessment(action,
                    body.has("risk_score") ? body.get("risk_score").decimalValue() : null,
                    body.path("risk_level").asText("UNKNOWN"), body.path("model_version").asText("unknown"));
        } catch (Exception ex) {
            log.warn("ML assessment unavailable; continuing after deterministic checks: {}", ex.getMessage());
            return new Assessment("UNAVAILABLE", null, "UNKNOWN", "ML service unavailable; fail-open");
        }
    }

    public record Assessment(String action, BigDecimal score, String level, String detail) {}

    private String validationSummary(String responseBody) {
        try {
            JsonNode details = mapper.readTree(responseBody).path("detail");
            if (!details.isArray()) return "request rejected";
            java.util.List<String> errors = new java.util.ArrayList<>();
            details.forEach(error -> errors.add(error.path("loc").toString() + ": " +
                    error.path("msg").asText("invalid value")));
            return String.join("; ", errors);
        } catch (Exception ignored) {
            return "request rejected";
        }
    }
}
