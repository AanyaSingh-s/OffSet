package com.demo.upimesh;

import com.demo.upimesh.model.Account;
import com.demo.upimesh.model.AccountRepository;
import com.demo.upimesh.model.OfflineWallet;
import com.demo.upimesh.model.OfflineWalletRepository;
import com.demo.upimesh.model.User;
import com.demo.upimesh.model.UserRepository;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;

/** Minimal isolated fixtures for the integration tests. */
@Component
@Profile("test")
public class TestDemoSeeder implements ApplicationRunner {
    private final UserRepository users;
    private final AccountRepository accounts;
    private final OfflineWalletRepository wallets;
    private final PasswordEncoder passwordEncoder;

    public TestDemoSeeder(UserRepository users, AccountRepository accounts,
                          OfflineWalletRepository wallets, PasswordEncoder passwordEncoder) {
        this.users = users;
        this.accounts = accounts;
        this.wallets = wallets;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        seed("alice", "Alice", "alice@demo", "1000.00");
        seed("bob", "Bob", "bob@demo", "500.00");
    }

    private void seed(String username, String name, String vpa, String balanceText) {
        User user = users.findByUsername(username).orElseGet(() ->
                users.save(new User(username, passwordEncoder.encode("password123"), name, vpa)));
        BigDecimal balance = new BigDecimal(balanceText);
        accounts.findById(user.getVpa()).orElseGet(() ->
                accounts.save(new Account(user.getVpa(), user.getFullName(), balance)));
        wallets.findByOwner(user.getUsername()).orElseGet(() -> wallets.save(
                new OfflineWallet(user.getUsername(), balance, new BigDecimal("2000.00"), new BigDecimal("10000.00"))));
    }
}
