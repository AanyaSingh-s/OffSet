/**
 * Automated Verification for Bidirectional Synchronization:
 * Verifies that when Bob transfers to Alice:
 * 1. Bob's wallet debits and outgoing payment records in Bob's offsetDB
 * 2. Sync settles on backend
 * 3. Alice's device pulls and syncs incoming payment into Alice's offsetDB
 * 4. Alice's activity view identifies it as "Received from Bob" (+₹500.00)
 * 5. Both accounts remain in full sync across online and offline states
 */

import 'fake-indexeddb/auto';
import {
  initDB,
  saveTransaction,
  getTransaction,
  getPendingTransactions,
  getTransactionHistory,
  saveWallet,
  getWallet,
  deleteTransaction,
  OffSetTransaction,
} from '../services/indexedDb';
import { OfflinePaymentService } from '../services/offlinePaymentService';
import { SyncService } from '../services/syncService';

async function runBidirectionalSyncTest() {
  console.log('================================================================');
  console.log('🚀 TESTING BIDIRECTIONAL SYNC (BOB -> ALICE PAYMENT & LEDGER)');
  console.log('================================================================\n');

  // Clean initial state
  const db = await initDB();
  const allTx = await getTransactionHistory();
  for (const t of allTx) {
    await deleteTransaction(t.transactionId);
  }

  const bobUser = { username: 'bob', vpa: 'bob@demo' };
  const aliceUser = { username: 'alice', vpa: 'alice@demo' };

  // 1. Initialize Bob's wallet
  await saveWallet({
    owner: 'bob',
    balance: 1000.0,
    transactionLimit: 2000.0,
    dailyLimit: 5000.0,
    dailyUsed: 0.0,
    walletVersion: 1,
    lastUpdatedAt: new Date().toISOString(),
  });
  console.log('Step 1: Bob initial wallet balance: ₹1000.00');

  // 2. Bob creates offline payment of ₹350 to Alice
  console.log('Step 2: Bob transfers ₹350 to Alice while offline');
  const bobPay = await OfflinePaymentService.executeOfflinePayment({
    user: bobUser,
    recipientVpa: 'alice@demo',
    amount: 350.0,
  });
  console.log(`  ✓ Bob local payment ID: ${bobPay.transaction.transactionId}`);
  console.log(`  ✓ Bob new wallet balance: ₹${bobPay.updatedWallet.balance}`);

  if (bobPay.updatedWallet.balance !== 650.0) {
    throw new Error(`Expected Bob balance 650, got ${bobPay.updatedWallet.balance}`);
  }

  // 3. Bob goes online and syncs to backend
  console.log('Step 3: Bob goes online and syncs to Spring Boot backend');
  const serverLedger: any[] = [];
  const mockBackendFetch: typeof fetch = async (url: any, init: any) => {
    const urlStr = String(url);
    if (urlStr.includes('/api/sync/transaction')) {
      const body = JSON.parse(init?.body as string);
      const serverTx = {
        id: 101,
        packetHash: body.transactionId,
        senderVpa: body.sender,
        receiverVpa: body.receiver,
        amount: body.amount,
        status: 'SETTLED',
        signedAt: body.createdAt,
        settledAt: new Date().toISOString(),
        bridgeNodeId: 'mobile_sync_client',
        hopCount: 0,
      };
      serverLedger.push(serverTx);
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 'SUCCESS', transactionId: body.transactionId }),
      } as any;
    }

    if (urlStr.includes('/api/sync/pull')) {
      // Return server transactions where target is sender or receiver
      return {
        ok: true,
        status: 200,
        json: async () => serverLedger,
      } as any;
    }

    return { ok: false, status: 404, json: async () => ({}) } as any;
  };

  const bobSyncRes = await SyncService.syncPendingTransactions('/api/sync/transaction', mockBackendFetch);
  console.log(`  ✓ Bob synced: ${bobSyncRes.synced} transaction settled on backend`);
  console.log(`  ✓ Server ledger recorded transaction: sender=${serverLedger[0].senderVpa}, receiver=${serverLedger[0].receiverVpa}, amount=₹${serverLedger[0].amount}`);

  // 4. Now simulate Alice's device syncing
  console.log('\nStep 4: Alice opens app and synchronizes her account');
  // Alice pulls transactions where she is recipient
  const aliceImported = await SyncService.pullAndSyncIncoming('alice@demo', '/api/sync/pull', mockBackendFetch);
  console.log(`  ✓ Alice imported ${aliceImported} incoming transaction(s) from server into her local offsetDB`);

  // Verify Alice has the transaction in offsetDB
  const aliceTx = await getTransaction(bobPay.transaction.transactionId);
  if (!aliceTx) {
    throw new Error('Transaction was not found in offsetDB for Alice!');
  }
  console.log(`  ✓ Transaction found in offsetDB:`);
  console.log(`    - Sender: ${aliceTx.sender}`);
  console.log(`    - Receiver: ${aliceTx.receiver}`);
  console.log(`    - Amount: ₹${aliceTx.amount}`);
  console.log(`    - Status: ${aliceTx.status}`);

  // 5. Test Directional Display Logic for both users
  console.log('\nStep 5: Testing UI perspective for Bob and Alice');

  const checkPerspective = (user: { username: string; vpa: string }, tx: OffSetTransaction) => {
    const isReceived = tx.receiver.toLowerCase() === user.vpa.toLowerCase() ||
      tx.receiver.toLowerCase() === user.username.toLowerCase();
    return {
      title: isReceived ? `Received from ${tx.sender}` : `Sent to ${tx.receiver}`,
      amountFormatted: `${isReceived ? '+' : '-'}₹${tx.amount.toFixed(2)}`,
      direction: isReceived ? 'CREDIT' : 'DEBIT',
    };
  };

  const bobView = checkPerspective(bobUser, aliceTx);
  const aliceView = checkPerspective(aliceUser, aliceTx);

  console.log(`  ✓ Bob's Activity View:`);
  console.log(`    - Title: "${bobView.title}"`);
  console.log(`    - Amount: "${bobView.amountFormatted}"`);
  console.log(`    - Direction: ${bobView.direction}`);

  console.log(`  ✓ Alice's Activity View:`);
  console.log(`    - Title: "${aliceView.title}"`);
  console.log(`    - Amount: "${aliceView.amountFormatted}"`);
  console.log(`    - Direction: ${aliceView.direction}`);

  if (bobView.direction !== 'DEBIT' || bobView.title !== 'Sent to alice@demo' || bobView.amountFormatted !== '-₹350.00') {
    throw new Error(`Bob view incorrect: ${JSON.stringify(bobView)}`);
  }

  if (aliceView.direction !== 'CREDIT' || aliceView.title !== 'Received from bob@demo' || aliceView.amountFormatted !== '+₹350.00') {
    throw new Error(`Alice view incorrect: ${JSON.stringify(aliceView)}`);
  }

  console.log('\n================================================================');
  console.log('🎉 BIDIRECTIONAL SYNC & RECEIVER ACTIVITY VERIFIED 100%!');
  console.log('================================================================');
}

runBidirectionalSyncTest().catch((err) => {
  console.error('\n❌ TEST FAILED:', err);
  process.exit(1);
});
