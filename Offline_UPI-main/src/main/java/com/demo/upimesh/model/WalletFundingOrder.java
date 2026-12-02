package com.demo.upimesh.model;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;

/**
 * Tracks Razorpay Orders used to fund an offline wallet so confirmations stay idempotent.
 */
@Entity
@Table(name = "wallet_funding_orders", indexes = {
        @Index(name = "idx_funding_order_id", columnList = "razorpayOrderId", unique = true),
        @Index(name = "idx_funding_payment_id", columnList = "razorpayPaymentId", unique = true)
})
public class WalletFundingOrder {

    public enum Status { CREATED, CREDITED, FAILED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String owner;

    @Column(nullable = false, unique = true, length = 64)
    private String razorpayOrderId;

    @Column(unique = true, length = 64)
    private String razorpayPaymentId;

    @Column(nullable = false, precision = 19, scale = 2)
    private BigDecimal amountInr;

    @Column(nullable = false)
    private Long amountPaise;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status;

    @Column(nullable = false)
    private Instant createdAt;

    private Instant creditedAt;

    public WalletFundingOrder() {}

    public WalletFundingOrder(String owner, String razorpayOrderId, BigDecimal amountInr, Long amountPaise) {
        this.owner = owner;
        this.razorpayOrderId = razorpayOrderId;
        this.amountInr = amountInr;
        this.amountPaise = amountPaise;
        this.status = Status.CREATED;
        this.createdAt = Instant.now();
    }

    public Long getId() { return id; }
    public String getOwner() { return owner; }
    public String getRazorpayOrderId() { return razorpayOrderId; }
    public String getRazorpayPaymentId() { return razorpayPaymentId; }
    public void setRazorpayPaymentId(String razorpayPaymentId) { this.razorpayPaymentId = razorpayPaymentId; }
    public BigDecimal getAmountInr() { return amountInr; }
    public Long getAmountPaise() { return amountPaise; }
    public Status getStatus() { return status; }
    public void setStatus(Status status) { this.status = status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getCreditedAt() { return creditedAt; }
    public void setCreditedAt(Instant creditedAt) { this.creditedAt = creditedAt; }
}
