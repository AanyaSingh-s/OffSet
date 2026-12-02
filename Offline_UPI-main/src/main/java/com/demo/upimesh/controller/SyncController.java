package com.demo.upimesh.controller;

import com.demo.upimesh.model.Account;
import com.demo.upimesh.model.AccountRepository;
import com.demo.upimesh.model.OfflineWallet;
import com.demo.upimesh.model.OfflineWalletRepository;
import com.demo.upimesh.model.Transaction;
import com.demo.upimesh.model.TransactionRepository;
import com.demo.upimesh.model.User;
import com.demo.upimesh.model.UserRepository;
import com.demo.upimesh.service.IdempotencyService;
import com.demo.upimesh.service.MlRiskClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.Principal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;

@RestController
@RequestMapping("/api/sync")
public class SyncController {
    private static final Logger log = LoggerFactory.getLogger(SyncController.class);
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final AccountRepository accountRepo;
    private final TransactionRepository txRepo;
    private final IdempotencyService idempotency;
    private final UserRepository userRepo;
    private final OfflineWalletRepository walletRepo;
    private final MlRiskClient mlRiskClient;

    public SyncController(AccountRepository accountRepo, TransactionRepository txRepo,
                          IdempotencyService idempotency, UserRepository userRepo,
                          OfflineWalletRepository walletRepo, MlRiskClient mlRiskClient) {
        this.accountRepo = accountRepo;
        this.txRepo = txRepo;
        this.idempotency = idempotency;
        this.userRepo = userRepo;
        this.walletRepo = walletRepo;
        this.mlRiskClient = mlRiskClient;
    }

    public static class SyncTransactionRequest {
        public String transactionId;
        public String sender;
        public String receiver;
        public BigDecimal amount;
        public String nonce;
        public String createdAt;
    }

    public record SyncTransactionResponse(String status, String transactionId,
                                          String message, Long ledgerTransactionId) {}

    @PostMapping("/transaction")
    @Transactional
    public ResponseEntity<SyncTransactionResponse> syncTransaction(
            @RequestBody SyncTransactionRequest req, Principal principal) {
        if (principal == null) return response(HttpStatus.UNAUTHORIZED, "FAILED", req, "Authentication required", null);
        if (req == null || blank(req.transactionId) || blank(req.sender) || blank(req.receiver) ||
                req.amount == null || req.amount.signum() <= 0 || blank(req.nonce)) {
            return response(HttpStatus.BAD_REQUEST, "FAILED", req, "Transaction fields are missing or invalid", null);
        }

        Optional<User> authenticated = userRepo.findByUsername(principal.getName());
        if (authenticated.isEmpty()) return response(HttpStatus.UNAUTHORIZED, "FAILED", req, "User account not found", null);
        User senderUser = authenticated.get();
        if (!senderUser.getVpa().equalsIgnoreCase(req.sender.trim()) && !senderUser.getUsername().equalsIgnoreCase(req.sender.trim())) {
            return response(HttpStatus.FORBIDDEN, "FAILED", req, "Sender does not match the authenticated user", null);
        }

        User receiverUser = findUserByVpaOrUsername(req.receiver.trim());
        String receiverVpa = (receiverUser != null) ? receiverUser.getVpa() : req.receiver.trim();
        Instant signedAt;
        try {
            signedAt = blank(req.createdAt) ? Instant.now() : Instant.parse(req.createdAt);
        } catch (Exception ex) {
            return response(HttpStatus.BAD_REQUEST, "FAILED", req, "createdAt must be an ISO-8601 timestamp", null);
        }

        String packetHash = stableHash("offline-sync:" + req.transactionId.trim());
        if (txRepo.existsByPacketHash(packetHash) || txRepo.existsByNonce(req.nonce.trim())) {
            return response(HttpStatus.OK, "DUPLICATE", req, "Transaction was already processed", null);
        }
        if (!idempotency.claim(packetHash)) {
            return response(HttpStatus.OK, "DUPLICATE", req, "Transaction is already being processed or settled", null);
        }

        boolean recorded = false;
        try {
            Account sender = accountRepo.findById(senderUser.getVpa()).orElseGet(() ->
                    accountRepo.save(new Account(senderUser.getVpa(), senderUser.getFullName(), BigDecimal.ZERO.setScale(2)))
            );
            Account receiver = accountRepo.findById(receiverVpa).orElseGet(() -> {
                String name = (receiverUser != null) ? receiverUser.getFullName() : receiverVpa;
                return accountRepo.save(new Account(receiverVpa, name, BigDecimal.ZERO.setScale(2)));
            });
            OfflineWallet senderWallet = walletRepo.findByOwner(senderUser.getUsername()).orElseGet(() ->
                    walletRepo.save(new OfflineWallet(senderUser.getUsername(), BigDecimal.ZERO.setScale(2),
                            new BigDecimal("2000.00"), new BigDecimal("10000.00")))
            );
            if (sender.getVpa().equalsIgnoreCase(receiver.getVpa())) {
                return response(HttpStatus.OK, "FAILED", req, "Cannot transfer to the same account", null);
            }

            resetDailyUsage(senderWallet);
            if (req.amount.compareTo(senderWallet.getTransactionLimit()) > 0 ||
                    senderWallet.getDailyUsed().add(req.amount).compareTo(senderWallet.getDailyLimit()) > 0 ||
                    senderWallet.getBalance().compareTo(req.amount) < 0 ||
                    sender.getBalance().compareTo(req.amount) < 0) {
                return response(HttpStatus.OK, "FAILED", req, "Insufficient balance or offline spending limit exceeded", null);
            }

            MlRiskClient.Assessment assessment = mlRiskClient.assess(sender.getVpa(), receiver.getVpa(),
                    req.amount, signedAt, sender.getBalance(),
                    senderWallet.getWalletVersion() == null ? 0L : senderWallet.getWalletVersion(),
                    packetHash, req.nonce.trim());
            if ("REJECT".equalsIgnoreCase(assessment.action()) || "FLAG".equalsIgnoreCase(assessment.action())) {
                Transaction riskRecord = saveTransaction(req, sender.getVpa(), receiver.getVpa(), packetHash,
                        signedAt, assessment, "REJECT".equalsIgnoreCase(assessment.action())
                                ? Transaction.Status.REJECTED : Transaction.Status.FLAGGED);
                recorded = true;
                return response(HttpStatus.OK, "FRAUD_FLAGGED", req,
                        "Transaction held by risk assessment (" + assessment.level() + ")", riskRecord.getId());
            }

            sender.setBalance(sender.getBalance().subtract(req.amount));
            receiver.setBalance(receiver.getBalance().add(req.amount));
            senderWallet.setBalance(senderWallet.getBalance().subtract(req.amount));
            senderWallet.setDailyUsed(senderWallet.getDailyUsed().add(req.amount));
            senderWallet.setWalletVersion(senderWallet.getWalletVersion() + 1);
            senderWallet.setUpdatedAt(Instant.now());

            if (receiverUser != null) {
                OfflineWallet receiverWallet = walletRepo.findByOwner(receiverUser.getUsername()).orElseGet(() ->
                        walletRepo.save(new OfflineWallet(receiverUser.getUsername(), BigDecimal.ZERO.setScale(2),
                                new BigDecimal("2000.00"), new BigDecimal("10000.00")))
                );
                receiverWallet.setBalance(receiverWallet.getBalance().add(req.amount));
                receiverWallet.setWalletVersion(receiverWallet.getWalletVersion() + 1);
                receiverWallet.setUpdatedAt(Instant.now());
                walletRepo.save(receiverWallet);
            }
            accountRepo.save(sender);
            accountRepo.save(receiver);
            walletRepo.save(senderWallet);

            Transaction saved = saveTransaction(req, sender.getVpa(), receiver.getVpa(), packetHash,
                    signedAt, assessment, Transaction.Status.SETTLED);
            recorded = true;
            log.info("Settled offline transaction {} for {} to {}", req.transactionId, sender.getVpa(), receiver.getVpa());
            return response(HttpStatus.OK, "SUCCESS", req, "Transaction settled successfully", saved.getId());
        } catch (RuntimeException ex) {
            log.error("Offline transaction sync failed for {}", req.transactionId, ex);
            throw ex;
        } finally {
            if (!recorded) idempotency.release(packetHash);
        }
    }

    @PostMapping("/batch")
    @Transactional
    public ResponseEntity<List<SyncTransactionResponse>> syncBatch(
            @RequestBody List<SyncTransactionRequest> batch, Principal principal) {
        if (batch == null) return ResponseEntity.badRequest().body(List.of());
        List<SyncTransactionResponse> results = new ArrayList<>();
        for (SyncTransactionRequest req : batch) {
            results.add(syncTransaction(req, principal).getBody());
        }
        return ResponseEntity.ok(results);
    }

    @GetMapping("/pull")
    @Transactional(readOnly = true)
    public ResponseEntity<?> pullTransactions(@RequestParam(required = false) String vpa, Principal principal) {
        if (principal == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        User user = userRepo.findByUsername(principal.getName()).orElse(null);
        if (user == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        if (!blank(vpa) && !vpa.equalsIgnoreCase(user.getVpa()) && !vpa.equalsIgnoreCase(user.getUsername())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body("Cannot read another user's transactions");
        }
        return ResponseEntity.ok(txRepo.findBySenderOrReceiver(user.getVpa(), user.getUsername()));
    }

    public static class ManualTransferRequest {
        public String sender;
        public String receiver;
        public BigDecimal amount;
        public String description;
    }

    public record ManualTransferResponse(
            boolean success,
            String message,
            String transactionId,
            String senderVpa,
            String receiverVpa,
            BigDecimal amount,
            BigDecimal senderAccountBalance,
            BigDecimal receiverAccountBalance,
            BigDecimal senderWalletBalance,
            BigDecimal receiverWalletBalance
    ) {}

    @PostMapping("/manual-request")
    @Transactional
    public ResponseEntity<?> manualTransfer(@RequestBody ManualTransferRequest req, Principal principal) {
        if (principal == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Authentication required");
        if (req == null || req.amount == null || req.amount.signum() <= 0) {
            return ResponseEntity.badRequest().body("Amount must be greater than zero");
        }

        String senderId = (req.sender != null && !req.sender.isBlank()) ? req.sender.trim() : principal.getName();
        String receiverId = (req.receiver != null && !req.receiver.isBlank()) ? req.receiver.trim() : "alice@demo";

        User senderUser = findUserByVpaOrUsername(senderId);
        User receiverUser = findUserByVpaOrUsername(receiverId);

        if (senderUser == null) {
            return ResponseEntity.badRequest().body("Sender user not found: " + senderId);
        }
        if (receiverUser == null) {
            return ResponseEntity.badRequest().body("Receiver user not found: " + receiverId);
        }

        if (senderUser.getVpa().equalsIgnoreCase(receiverUser.getVpa())) {
            return ResponseEntity.badRequest().body("Cannot transfer to the same account");
        }

        Account senderAcc = accountRepo.findById(senderUser.getVpa()).orElseGet(() ->
                accountRepo.save(new Account(senderUser.getVpa(), senderUser.getFullName(), new BigDecimal("1000.00"))));
        Account receiverAcc = accountRepo.findById(receiverUser.getVpa()).orElseGet(() ->
                accountRepo.save(new Account(receiverUser.getVpa(), receiverUser.getFullName(), BigDecimal.ZERO.setScale(2))));

        OfflineWallet senderWallet = walletRepo.findByOwner(senderUser.getUsername()).orElseGet(() ->
                walletRepo.save(new OfflineWallet(senderUser.getUsername(), new BigDecimal("1000.00"),
                        new BigDecimal("2000.00"), new BigDecimal("10000.00"))));
        OfflineWallet receiverWallet = walletRepo.findByOwner(receiverUser.getUsername()).orElseGet(() ->
                walletRepo.save(new OfflineWallet(receiverUser.getUsername(), BigDecimal.ZERO.setScale(2),
                        new BigDecimal("2000.00"), new BigDecimal("10000.00"))));

        // Deduct sender balances
        senderAcc.setBalance(senderAcc.getBalance().subtract(req.amount));
        senderWallet.setBalance(senderWallet.getBalance().subtract(req.amount).max(BigDecimal.ZERO));
        senderWallet.setDailyUsed(senderWallet.getDailyUsed().add(req.amount));
        senderWallet.setWalletVersion(senderWallet.getWalletVersion() + 1);
        senderWallet.setUpdatedAt(Instant.now());

        // Credit receiver balances
        receiverAcc.setBalance(receiverAcc.getBalance().add(req.amount));
        receiverWallet.setBalance(receiverWallet.getBalance().add(req.amount));
        receiverWallet.setWalletVersion(receiverWallet.getWalletVersion() + 1);
        receiverWallet.setUpdatedAt(Instant.now());

        accountRepo.save(senderAcc);
        accountRepo.save(receiverAcc);
        walletRepo.save(senderWallet);
        walletRepo.save(receiverWallet);

        String txId = "tx_man_" + System.currentTimeMillis() + "_" + java.util.UUID.randomUUID().toString().substring(0, 8);
        String packetHash = stableHash("manual-req:" + txId);
        String nonce = "nonce_man_" + java.util.UUID.randomUUID().toString().substring(0, 10);

        Transaction tx = new Transaction();
        tx.setPacketHash(packetHash);
        tx.setNonce(nonce);
        tx.setSenderVpa(senderUser.getVpa());
        tx.setReceiverVpa(receiverUser.getVpa());
        tx.setAmount(req.amount);
        tx.setSignedAt(Instant.now());
        tx.setSettledAt(Instant.now());
        tx.setBridgeNodeId("manual_request_simulation");
        tx.setHopCount(0);
        tx.setStatus(Transaction.Status.SETTLED);
        tx.setRiskScore(BigDecimal.ZERO);
        tx.setRiskLevel("LOW");
        tx.setMlDecision("ALLOW");
        txRepo.save(tx);

        log.info("Manual transfer simulated: sender={}, receiver={}, amount=₹{}",
                senderUser.getVpa(), receiverUser.getVpa(), req.amount);

        return ResponseEntity.ok(new ManualTransferResponse(
                true,
                "Transfer of ₹" + req.amount + " completed successfully from " + senderUser.getVpa() + " to " + receiverUser.getVpa(),
                txId,
                senderUser.getVpa(),
                receiverUser.getVpa(),
                req.amount,
                senderAcc.getBalance(),
                receiverAcc.getBalance(),
                senderWallet.getBalance(),
                receiverWallet.getBalance()
        ));
    }

    private User findUserByVpaOrUsername(String identifier) {
        if (identifier == null || identifier.isBlank()) return null;
        String id = identifier.trim();
        Optional<User> byVpa = userRepo.findByVpa(id);
        if (byVpa.isPresent()) return byVpa.get();
        Optional<User> byUser = userRepo.findByUsername(id);
        if (byUser.isPresent()) return byUser.get();
        if (!id.contains("@")) {
            return userRepo.findByVpa(id + "@demo").orElse(null);
        }
        return null;
    }

    private Transaction saveTransaction(SyncTransactionRequest req, String senderVpa, String receiverVpa,
                                        String packetHash, Instant signedAt,
                                        MlRiskClient.Assessment assessment, Transaction.Status status) {
        Transaction tx = new Transaction();
        tx.setPacketHash(packetHash);
        tx.setNonce(req.nonce.trim());
        tx.setSenderVpa(senderVpa);
        tx.setReceiverVpa(receiverVpa);
        tx.setAmount(req.amount);
        tx.setSignedAt(signedAt);
        tx.setSettledAt(Instant.now());
        tx.setBridgeNodeId("mobile_sync_client");
        tx.setHopCount(0);
        tx.setStatus(status);
        tx.setRiskScore(assessment.score());
        tx.setRiskLevel(assessment.level());
        tx.setMlDecision(assessment.action());
        return txRepo.save(tx);
    }

    private void resetDailyUsage(OfflineWallet wallet) {
        LocalDate today = LocalDate.now(IST);
        if (!today.equals(wallet.getDailyUsageDate())) {
            wallet.setDailyUsageDate(today);
            wallet.setDailyUsed(BigDecimal.ZERO.setScale(2));
        }
    }

    private static ResponseEntity<SyncTransactionResponse> response(HttpStatus httpStatus, String result,
                                                                     SyncTransactionRequest req,
                                                                     String message, Long id) {
        return ResponseEntity.status(httpStatus).body(new SyncTransactionResponse(result,
                req == null ? null : req.transactionId, message, id));
    }

    private static boolean blank(String value) {
        return value == null || value.trim().isEmpty();
    }

    private static String stableHash(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }
}
