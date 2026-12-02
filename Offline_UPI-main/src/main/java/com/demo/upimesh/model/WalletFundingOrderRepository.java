package com.demo.upimesh.model;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface WalletFundingOrderRepository extends JpaRepository<WalletFundingOrder, Long> {
    Optional<WalletFundingOrder> findByRazorpayOrderId(String razorpayOrderId);
    Optional<WalletFundingOrder> findByRazorpayPaymentId(String razorpayPaymentId);
    boolean existsByRazorpayPaymentId(String razorpayPaymentId);
}
