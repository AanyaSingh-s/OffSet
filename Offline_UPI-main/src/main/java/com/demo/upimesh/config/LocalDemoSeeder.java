package com.demo.upimesh.config;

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

/** Repeatable, local-profile-only seed data for the two-user demonstration. */
@Component
@Profile("local")
public class LocalDemoSeeder implements ApplicationRunner {
    private final UserRepository users;
    private final AccountRepository accounts;
    private final OfflineWalletRepository wallets;
    private final PasswordEncoder encoder;

    public LocalDemoSeeder(UserRepository users, AccountRepository accounts,
                           OfflineWalletRepository wallets, PasswordEncoder encoder) {
        this.users = users;
        this.accounts = accounts;
        this.wallets = wallets;
        this.encoder = encoder;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        seed("alice", "Alice", "alice@demo", "alice-demo-only", "2000.00");
        seed("bob", "Bob", "bob@demo", "bob-demo-only", "500.00");
    }

    private void seed(String username, String name, String vpa, String password, String balanceText) {
        User user = users.findByUsername(username).orElseGet(() ->
                users.save(new User(username, encoder.encode(password), name, vpa)));
        // This profile is for the local demo. Restore the documented demo password
        // even when the persistent H2 database already contains the demo account.
        user.setPassword(encoder.encode(password));
        users.save(user);
        BigDecimal initial = new BigDecimal(balanceText);
        accounts.findById(user.getVpa()).orElseGet(() -> accounts.save(
                new Account(user.getVpa(), user.getFullName(), initial)));
        wallets.findByOwner(user.getUsername()).orElseGet(() -> wallets.save(
                new OfflineWallet(user.getUsername(), initial, new BigDecimal("2000.00"), new BigDecimal("10000.00"))));
    }
}
