package com.demo.upimesh.service;

import com.demo.upimesh.crypto.HybridCryptoService;
import com.demo.upimesh.model.MeshPacket;
import com.demo.upimesh.model.PaymentInstruction;
import com.demo.upimesh.model.Account;
import com.demo.upimesh.model.AccountRepository;
import com.demo.upimesh.model.TransactionRepository;
import com.demo.upimesh.model.Transaction;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Instant;

/**
 * Orchestrates the full server-side pipeline for one inbound packet from a
 * bridge node:
 *
 *   1. Hash the ciphertext.
 *   2. Try to claim that hash via the idempotency cache.
 *      - If already claimed: this is a duplicate. Drop it.
 *   3. Decrypt the ciphertext with the server's private key.
 *      - If decryption fails: tampered or junk. Reject.
 *   4. Check freshness — reject if signedAt is too old (replay protection).
 *   5. Hand off to SettlementService for the actual debit/credit.
 */
@Service
public class BridgeIngestionService {

    private static final Logger log = LoggerFactory.getLogger(BridgeIngestionService.class);

    private final HybridCryptoService crypto;
    private final IdempotencyService idempotency;
    private final SettlementService settlement;
    private final AccountRepository accounts;
    private final TransactionRepository transactions;
    private final MlRiskClient mlRiskClient;

    public BridgeIngestionService(HybridCryptoService crypto, IdempotencyService idempotency,
                                  SettlementService settlement, AccountRepository accounts,
                                  TransactionRepository transactions, MlRiskClient mlRiskClient) {
        this.crypto = crypto;
        this.idempotency = idempotency;
        this.settlement = settlement;
        this.accounts = accounts;
        this.transactions = transactions;
        this.mlRiskClient = mlRiskClient;
    }

    @Value("${upi.mesh.packet-max-age-seconds:86400}")
    private long maxAgeSeconds;

    public IngestResult ingest(MeshPacket packet, String bridgeNodeId, int hopCount) {
        return ingest(packet, bridgeNodeId, hopCount, null);
    }

    public IngestResult ingest(MeshPacket packet, String bridgeNodeId, int hopCount, String authorizedSenderVpa) {
        String packetHash = null;
        boolean claimHeld = false;
        boolean transactionRecorded = false;
        try {
            if (packet == null || packet.getCiphertext() == null || packet.getCiphertext().isBlank()) {
                return IngestResult.invalid("?", "missing_ciphertext");
            }
            packetHash = crypto.hashCiphertext(packet.getCiphertext());

            if (transactions.existsByPacketHash(packetHash)) return IngestResult.duplicate(packetHash);

            // ---- Idempotency gate ----
            if (!idempotency.claim(packetHash)) {
                log.info("DUPLICATE packet {} from bridge {} — dropped",
                        packetHash.substring(0, 12) + "...", bridgeNodeId);
                return IngestResult.duplicate(packetHash);
            }
            claimHeld = true;

            // ---- Decrypt ----
            PaymentInstruction instruction;
            try {
                instruction = crypto.decrypt(packet.getCiphertext());
            } catch (Exception e) {
                log.warn("Decryption failed for packet {}: {}",
                        packetHash.substring(0, 12) + "...", e.getMessage());
                return IngestResult.invalid(packetHash, "decryption_failed");
            }

            if (authorizedSenderVpa != null && !authorizedSenderVpa.equalsIgnoreCase(instruction.getSenderVpa())) {
                return IngestResult.invalid(packetHash, "sender_not_authorized");
            }

            // ---- Freshness check (replay protection) ----
            long ageSeconds = (Instant.now().toEpochMilli() - instruction.getSignedAt()) / 1000;
            if (ageSeconds > maxAgeSeconds) {
                log.warn("Packet {} too old ({}s), rejected",
                        packetHash.substring(0, 12) + "...", ageSeconds);
                return IngestResult.invalid(packetHash, "stale_packet");
            }
            if (ageSeconds < -300) { // small clock-skew tolerance
                return IngestResult.invalid(packetHash, "future_dated");
            }

            if (instruction.getSenderVpa() == null || instruction.getReceiverVpa() == null ||
                    instruction.getAmount() == null || instruction.getAmount().signum() <= 0 ||
                    instruction.getSignedAt() == null || instruction.getNonce() == null) {
                return IngestResult.invalid(packetHash, "invalid_payment_instruction");
            }

            Account sender = accounts.findById(instruction.getSenderVpa())
                    .orElseThrow(() -> new IllegalArgumentException("Unknown sender VPA"));
            accounts.findById(instruction.getReceiverVpa())
                    .orElseThrow(() -> new IllegalArgumentException("Unknown receiver VPA"));
            Instant signedAt = Instant.ofEpochMilli(instruction.getSignedAt());
            MlRiskClient.Assessment assessment = mlRiskClient.assess(
                    instruction.getSenderVpa(), instruction.getReceiverVpa(), instruction.getAmount(),
                    signedAt, sender.getBalance(), sender.getVersion() == null ? 0L : sender.getVersion(),
                    packetHash, instruction.getNonce());

            if ("REJECT".equalsIgnoreCase(assessment.action())) {
                Transaction rejected = settlement.recordDecision(instruction, packetHash, bridgeNodeId,
                        hopCount, Transaction.Status.REJECTED, assessment);
                transactionRecorded = true;
                return IngestResult.fromTransaction(packetHash, rejected);
            }
            if ("FLAG".equalsIgnoreCase(assessment.action())) {
                Transaction flagged = settlement.recordDecision(instruction, packetHash, bridgeNodeId,
                        hopCount, Transaction.Status.FLAGGED, assessment);
                transactionRecorded = true;
                return IngestResult.fromTransaction(packetHash, flagged);
            }

            // ---- Settle ----
            Transaction tx = settlement.settle(instruction, packetHash, bridgeNodeId, hopCount, assessment);
            transactionRecorded = tx.getId() != null;
            return IngestResult.fromTransaction(packetHash, tx);

        } catch (Exception e) {
            log.error("Ingestion error for packet {}: {}", packetHash, e.getMessage(), e);
            return IngestResult.invalid(packetHash == null ? "?" : packetHash, "internal_error");
        } finally {
            if (claimHeld && !transactionRecorded) idempotency.release(packetHash);
        }
    }

    public record IngestResult(String outcome, String packetHash, String reason, Long transactionId) {
        public static IngestResult settled(String hash, Transaction tx) {
            return new IngestResult("SETTLED", hash, null, tx.getId());
        }
        public static IngestResult fromTransaction(String hash, Transaction tx) {
            return switch (tx.getStatus()) {
                case SETTLED -> settled(hash, tx);
                case FLAGGED -> new IngestResult("FLAGGED", hash, tx.getMlDecision(), tx.getId());
                case REJECTED -> new IngestResult("REJECTED", hash, tx.getMlDecision(), tx.getId());
            };
        }
        public static IngestResult duplicate(String hash) {
            return new IngestResult("DUPLICATE_DROPPED", hash, null, null);
        }
        public static IngestResult invalid(String hash, String reason) {
            return new IngestResult("INVALID", hash, reason, null);
        }
    }
}
