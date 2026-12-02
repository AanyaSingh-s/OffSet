package com.demo.upimesh.controller;

import com.demo.upimesh.service.MlRiskClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class HealthController {
    private final MlRiskClient mlRiskClient;

    public HealthController(MlRiskClient mlRiskClient) {
        this.mlRiskClient = mlRiskClient;
    }

    @GetMapping("/api/health")
    public Map<String, Object> health() {
        return Map.of("backend", "up", "ml", mlRiskClient.health());
    }
}
