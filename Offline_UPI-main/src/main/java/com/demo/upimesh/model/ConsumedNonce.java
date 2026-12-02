package com.demo.upimesh.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

/** Persistent replay guard for authenticated mobile sync requests, including rejected requests. */
@Entity
@Table(name = "consumed_nonces")
public class ConsumedNonce {
    @Id
    @Column(length = 128)
    private String nonce;
    @Column(nullable = false)
    private Instant consumedAt;

    protected ConsumedNonce() {}
    public ConsumedNonce(String nonce) { this.nonce = nonce; this.consumedAt = Instant.now(); }
}
