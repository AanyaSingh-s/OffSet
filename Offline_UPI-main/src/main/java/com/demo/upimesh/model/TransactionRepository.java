package com.demo.upimesh.model;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface TransactionRepository extends JpaRepository<Transaction, Long> {
    List<Transaction> findTop20ByOrderByIdDesc();
    boolean existsByPacketHash(String packetHash);
    boolean existsByNonce(String nonce);

    @Query("SELECT t FROM Transaction t WHERE t.senderVpa = :vpa OR t.receiverVpa = :vpa OR t.senderVpa = :username OR t.receiverVpa = :username ORDER BY t.id DESC")
    List<Transaction> findBySenderOrReceiver(@Param("vpa") String vpa, @Param("username") String username);
}
