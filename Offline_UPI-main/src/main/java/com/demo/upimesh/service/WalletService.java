package com.demo.upimesh.service;

import com.demo.upimesh.dto.AuthDtos.FundWalletResponse;
import com.demo.upimesh.dto.AuthDtos.RazorpayOrderResponse;
import com.demo.upimesh.dto.AuthDtos.WalletLimitsResponse;
import com.demo.upimesh.model.Account;
import com.demo.upimesh.model.AccountRepository;
import com.demo.upimesh.model.OfflineWallet;
import com.demo.upimesh.model.OfflineWalletRepository;
import com.demo.upimesh.model.Transaction;
import com.demo.upimesh.model.TransactionRepository;
import com.demo.upimesh.model.User;
import com.demo.upimesh.model.UserRepository;
import com.demo.upimesh.model.WalletFundingOrder;
import com.demo.upimesh.model.WalletFundingOrderRepository;
import com.razorpay.RazorpayException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import java.util.UUID;

@Service
public class WalletService {

    private static final Logger log = LoggerFactory.getLogger(WalletService.class);

    private final OfflineWalletRepository walletRepository;
    private final AccountRepository accountRepository;
    private final UserRepository userRepository;
    private final WalletFundingOrderRepository fundingOrderRepository;
    private final RazorpayGatewayService razorpay;
    private final TransactionRepository transactionRepository;

    public WalletService(OfflineWalletRepository walletRepository,
                         AccountRepository accountRepository,
                         UserRepository userRepository,
                         WalletFundingOrderRepository fundingOrderRepository,
                         RazorpayGatewayService razorpay,
                         TransactionRepository transactionRepository) {
        this.walletRepository = walletRepository;
        this.accountRepository = accountRepository;
        this.userRepository = userRepository;
        this.fundingOrderRepository = fundingOrderRepository;
        this.razorpay = razorpay;
        this.transactionRepository = transactionRepository;
    }

    public Map<String, Object> getFundingConfig() {
        return razorpay.publicConfig();
    }

    @Transactional
    public OfflineWallet getOrCreateWallet(String owner) {
        OfflineWallet wallet = walletRepository.findByOwner(owner).orElseGet(() -> {
            OfflineWallet created = new OfflineWallet(owner, BigDecimal.ZERO.setScale(2),
                    new BigDecimal("2000.00"), new BigDecimal("10000.00"));
            log.info("Initialized default offline wallet for owner: {}", owner);
            return walletRepository.save(created);
        });
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Kolkata"));
        if (!today.equals(wallet.getDailyUsageDate())) {
            wallet.setDailyUsageDate(today);
            wallet.setDailyUsed(BigDecimal.ZERO.setScale(2));
            wallet.setUpdatedAt(Instant.now());
            walletRepository.save(wallet);
        }
        return wallet;
    }

    @Transactional
    public OfflineWallet getWallet(String owner) {
        return getOrCreateWallet(owner);
    }

    /** Local mock gateway when Razorpay keys are not configured. */
    @Transactional
    public FundWalletResponse fundWallet(String owner, BigDecimal amount) {
        if (razorpay.isLiveConfigured()) {
            throw new IllegalArgumentException(
                    "Razorpay is enabled. Create an order via /api/wallet/razorpay/order and confirm payment instead of /fund.");
        }
        validateFundingAmount(owner, amount);
        String mockGatewayTxId = "mock_pay_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        OfflineWallet saved = creditBalances(owner, amount);
        log.info("Mock funded wallet: owner={}, amount=₹{}, gatewayTxId={}", owner, amount, mockGatewayTxId);
        return new FundWalletResponse(
                true,
                "Wallet funded successfully via mock payment gateway (Razorpay not configured)",
                mockGatewayTxId,
                amount,
                saved.getBalance(),
                saved.getWalletVersion(),
                saved
        );
    }

    @Transactional
    public RazorpayOrderResponse createRazorpayOrder(String owner, BigDecimal amount) {
        if (!razorpay.isLiveConfigured()) {
            throw new IllegalStateException("Razorpay is not configured on this server");
        }
        validateFundingAmount(owner, amount);
        User user = userRepository.findByUsername(owner)
                .orElseThrow(() -> new IllegalArgumentException("Unknown wallet owner"));
        String receipt = ("wal_" + owner + "_" + System.currentTimeMillis());
        if (receipt.length() > 40) {
            receipt = receipt.substring(0, 40);
        }
        try {
            RazorpayGatewayService.CreatedOrder created =
                    razorpay.createOrder(amount, receipt, owner, user.getVpa());
            fundingOrderRepository.save(new WalletFundingOrder(
                    owner, created.orderId(), created.amountInr(), created.amountPaise()));
            return new RazorpayOrderResponse(
                    created.orderId(),
                    created.keyId(),
                    created.currency(),
                    created.amountPaise(),
                    created.amountInr(),
                    receipt
            );
        } catch (RazorpayException ex) {
            throw new IllegalStateException("Unable to create Razorpay order: " + ex.getMessage(), ex);
        }
    }

    @Transactional
    public FundWalletResponse confirmRazorpayPayment(String owner, String orderId, String paymentId, String signature) {
        if (!razorpay.isLiveConfigured()) {
            throw new IllegalStateException("Razorpay is not configured on this server");
        }
        if (orderId == null || paymentId == null || signature == null) {
            throw new IllegalArgumentException("Missing Razorpay confirmation fields");
        }

        WalletFundingOrder funding = fundingOrderRepository.findByRazorpayOrderId(orderId)
                .orElseThrow(() -> new IllegalArgumentException("Unknown Razorpay order"));

        if (!funding.getOwner().equals(owner)) {
            throw new IllegalArgumentException("Order does not belong to the authenticated user");
        }

        if (funding.getStatus() == WalletFundingOrder.Status.CREDITED) {
            OfflineWallet wallet = getOrCreateWallet(owner);
            return new FundWalletResponse(
                    true,
                    "Payment already credited (idempotent)",
                    funding.getRazorpayPaymentId(),
                    funding.getAmountInr(),
                    wallet.getBalance(),
                    wallet.getWalletVersion(),
                    wallet
            );
        }

        if (fundingOrderRepository.existsByRazorpayPaymentId(paymentId)
                && (funding.getRazorpayPaymentId() == null || !paymentId.equals(funding.getRazorpayPaymentId()))) {
            throw new IllegalArgumentException("Payment id already used for another funding order");
        }

        if (!razorpay.verifyPaymentSignature(orderId, paymentId, signature)) {
            funding.setStatus(WalletFundingOrder.Status.FAILED);
            fundingOrderRepository.save(funding);
            throw new IllegalArgumentException("Invalid Razorpay payment signature");
        }

        validateFundingAmount(owner, funding.getAmountInr());
        OfflineWallet saved = creditBalances(owner, funding.getAmountInr());
        funding.setRazorpayPaymentId(paymentId);
        funding.setStatus(WalletFundingOrder.Status.CREDITED);
        funding.setCreditedAt(Instant.now());
        fundingOrderRepository.save(funding);

        log.info("Razorpay funded wallet: owner={}, amount=₹{}, paymentId={}", owner, funding.getAmountInr(), paymentId);
        return new FundWalletResponse(
                true,
                "Wallet funded successfully via Razorpay",
                paymentId,
                funding.getAmountInr(),
                saved.getBalance(),
                saved.getWalletVersion(),
                saved
        );
    }

    private void validateFundingAmount(String owner, BigDecimal amount) {
        if (owner == null || owner.trim().isEmpty()) {
            throw new IllegalArgumentException("Authenticated user ownership required");
        }
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Funding amount must be greater than zero");
        }
        OfflineWallet wallet = getOrCreateWallet(owner);
        if (amount.compareTo(wallet.getTransactionLimit()) > 0) {
            throw new IllegalArgumentException(String.format(
                    "Funding amount ₹%.2f exceeds transaction limit of ₹%.2f",
                    amount, wallet.getTransactionLimit()));
        }
        BigDecimal newDailyUsed = wallet.getDailyUsed().add(amount);
        if (newDailyUsed.compareTo(wallet.getDailyLimit()) > 0) {
            BigDecimal remaining = wallet.getDailyLimit().subtract(wallet.getDailyUsed()).max(BigDecimal.ZERO);
            throw new IllegalArgumentException(String.format(
                    "Funding amount ₹%.2f exceeds remaining daily limit of ₹%.2f", amount, remaining));
        }
    }

    private OfflineWallet creditBalances(String owner, BigDecimal amount) {
        OfflineWallet wallet = getOrCreateWallet(owner);
        User user = userRepository.findByUsername(owner)
                .orElseThrow(() -> new IllegalArgumentException("Unknown wallet owner"));
        Account account = accountRepository.findById(user.getVpa())
                .orElseThrow(() -> new IllegalArgumentException("Core account not found for wallet owner"));

        wallet.setBalance(wallet.getBalance().add(amount));
        wallet.setDailyUsed(wallet.getDailyUsed().add(amount));
        wallet.setWalletVersion(wallet.getWalletVersion() + 1);
        wallet.setUpdatedAt(Instant.now());
        account.setBalance(account.getBalance().add(amount));
        accountRepository.save(account);

        try {
            Transaction tx = new Transaction();
            String ref = "fund_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
            tx.setPacketHash(ref);
            tx.setNonce("nonce_" + ref);
            tx.setSenderVpa("Razorpay Gateway");
            tx.setReceiverVpa(user.getVpa());
            tx.setAmount(amount);
            tx.setSignedAt(Instant.now());
            tx.setSettledAt(Instant.now());
            tx.setBridgeNodeId("razorpay_gateway");
            tx.setHopCount(0);
            tx.setStatus(Transaction.Status.SETTLED);
            transactionRepository.save(tx);
        } catch (Exception ex) {
            log.warn("Could not save funding transaction record: {}", ex.getMessage());
        }

        return walletRepository.save(wallet);
    }

    @Transactional
    public WalletLimitsResponse getLimits(String owner) {
        OfflineWallet wallet = getOrCreateWallet(owner);
        BigDecimal remaining = wallet.getDailyLimit().subtract(wallet.getDailyUsed());
        if (remaining.compareTo(BigDecimal.ZERO) < 0) {
            remaining = BigDecimal.ZERO.setScale(2);
        }

        return new WalletLimitsResponse(
                wallet.getOwner(),
                wallet.getTransactionLimit(),
                wallet.getDailyLimit(),
                wallet.getDailyUsed(),
                remaining,
                wallet.getBalance(),
                wallet.getWalletVersion()
        );
    }
}
