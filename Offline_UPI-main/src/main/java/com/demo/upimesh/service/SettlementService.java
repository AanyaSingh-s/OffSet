package com.demo.upimesh.service;

import com.demo.upimesh.model.Account;
import com.demo.upimesh.model.AccountRepository;
import com.demo.upimesh.model.PaymentInstruction;
import com.demo.upimesh.model.Transaction;
import com.demo.upimesh.model.TransactionRepository;
import com.demo.upimesh.model.OfflineWallet;
import com.demo.upimesh.model.OfflineWalletRepository;
import com.demo.upimesh.model.User;
import com.demo.upimesh.model.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

/**
 * Where the actual ledger update happens. Wrapped in a DB transaction so either
 * BOTH the debit and credit happen, or neither does.
 *
 * The @Version column on Account gives us optimistic locking — if two threads
 * somehow get past idempotency and both try to debit the same account, the
 * second one will fail with OptimisticLockException rather than corrupting
 * the balance. (In a demo the idempotency layer should always catch this first,
 * but defense in depth.)
 */
@Service
public class SettlementService {

    private static final Logger log = LoggerFactory.getLogger(SettlementService.class);

    private final AccountRepository accounts;
    private final TransactionRepository transactions;
    private final UserRepository users;
    private final OfflineWalletRepository wallets;

    public SettlementService(AccountRepository accounts, TransactionRepository transactions,
                             UserRepository users, OfflineWalletRepository wallets) {
        this.accounts = accounts;
        this.transactions = transactions;
        this.users = users;
        this.wallets = wallets;
    }

    @Transactional
    public Transaction settle(PaymentInstruction instruction, String packetHash,
                              String bridgeNodeId, int hopCount, MlRiskClient.Assessment assessment) {

        Account sender = accounts.findById(instruction.getSenderVpa())
                .orElseThrow(() -> new IllegalArgumentException(
                        "Unknown sender VPA: " + instruction.getSenderVpa()));

        Account receiver = accounts.findById(instruction.getReceiverVpa())
                .orElseThrow(() -> new IllegalArgumentException(
                        "Unknown receiver VPA: " + instruction.getReceiverVpa()));

        BigDecimal amount = instruction.getAmount();
        if (amount == null || amount.signum() <= 0 || amount.stripTrailingZeros().scale() > 2) {
            throw new IllegalArgumentException("Amount must be positive and use no more than two decimal places");
        }
        if (sender.getVpa().equalsIgnoreCase(receiver.getVpa())) {
            throw new IllegalArgumentException("Sender and receiver must be different accounts");
        }

        if (sender.getBalance().compareTo(amount) < 0) {
            log.warn("Insufficient balance: {} has ₹{}, tried to send ₹{}",
                    sender.getVpa(), sender.getBalance(), amount);
            return recordDecision(instruction, packetHash, bridgeNodeId, hopCount,
                    Transaction.Status.REJECTED, assessment);
        }

        OfflineWallet senderWallet = walletForVpa(instruction.getSenderVpa());
        OfflineWallet receiverWallet = walletForVpa(instruction.getReceiverVpa());
        if (senderWallet != null) {
            resetDailyUsage(senderWallet);
            if (amount.compareTo(senderWallet.getTransactionLimit()) > 0 ||
                    senderWallet.getDailyUsed().add(amount).compareTo(senderWallet.getDailyLimit()) > 0 ||
                    senderWallet.getBalance().compareTo(amount) < 0) {
                return recordDecision(instruction, packetHash, bridgeNodeId, hopCount,
                        Transaction.Status.REJECTED, assessment);
            }
        }

        sender.setBalance(sender.getBalance().subtract(amount));
        receiver.setBalance(receiver.getBalance().add(amount));
        accounts.save(sender);
        accounts.save(receiver);

        if (senderWallet != null) {
            senderWallet.setBalance(senderWallet.getBalance().subtract(amount));
            senderWallet.setDailyUsed(senderWallet.getDailyUsed().add(amount));
            senderWallet.setWalletVersion(senderWallet.getWalletVersion() + 1);
            senderWallet.setUpdatedAt(Instant.now());
            wallets.save(senderWallet);
        }
        if (receiverWallet != null) {
            receiverWallet.setBalance(receiverWallet.getBalance().add(amount));
            receiverWallet.setWalletVersion(receiverWallet.getWalletVersion() + 1);
            receiverWallet.setUpdatedAt(Instant.now());
            wallets.save(receiverWallet);
        }

        Transaction tx = new Transaction();
        tx.setPacketHash(packetHash);
        tx.setNonce(instruction.getNonce());
        tx.setSenderVpa(instruction.getSenderVpa());
        tx.setReceiverVpa(instruction.getReceiverVpa());
        tx.setAmount(amount);
        tx.setSignedAt(Instant.ofEpochMilli(instruction.getSignedAt()));
        tx.setSettledAt(Instant.now());
        tx.setBridgeNodeId(bridgeNodeId);
        tx.setHopCount(hopCount);
        tx.setStatus(Transaction.Status.SETTLED);
        applyAssessment(tx, assessment);
        transactions.save(tx);

        log.info("SETTLED ₹{} from {} to {} (packetHash={}, bridge={}, hops={})",
                amount, sender.getVpa(), receiver.getVpa(),
                packetHash.substring(0, 12) + "...", bridgeNodeId, hopCount);

        return tx;
    }

    @Transactional
    public Transaction recordDecision(PaymentInstruction instruction, String packetHash,
                                      String bridgeNodeId, int hopCount,
                                      Transaction.Status status, MlRiskClient.Assessment assessment) {
        Transaction tx = new Transaction();
        tx.setPacketHash(packetHash);
        tx.setNonce(instruction.getNonce());
        tx.setSenderVpa(instruction.getSenderVpa());
        tx.setReceiverVpa(instruction.getReceiverVpa());
        tx.setAmount(instruction.getAmount());
        tx.setSignedAt(Instant.ofEpochMilli(instruction.getSignedAt()));
        tx.setSettledAt(Instant.now());
        tx.setBridgeNodeId(bridgeNodeId);
        tx.setHopCount(hopCount);
        tx.setStatus(status);
        applyAssessment(tx, assessment);
        return transactions.save(tx);
    }

    private void applyAssessment(Transaction tx, MlRiskClient.Assessment assessment) {
        if (assessment == null) return;
        tx.setRiskScore(assessment.score());
        tx.setRiskLevel(assessment.level());
        tx.setMlDecision(assessment.action());
    }

    private OfflineWallet walletForVpa(String vpa) {
        return users.findByVpa(vpa).map(User::getUsername)
                .flatMap(wallets::findByOwner).orElse(null);
    }

    private void resetDailyUsage(OfflineWallet wallet) {
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Kolkata"));
        if (!today.equals(wallet.getDailyUsageDate())) {
            wallet.setDailyUsageDate(today);
            wallet.setDailyUsed(BigDecimal.ZERO.setScale(2));
        }
    }
}
