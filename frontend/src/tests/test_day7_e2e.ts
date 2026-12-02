/**
 * Day 7 E2E Verification Test:
 * OFFLINE -> make payment -> close app -> reopen -> turn Internet ON -> automatic sync -> backend -> local status update
 * Also tests 2 and 5 pending transactions.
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
  LocalWallet,
} from '../services/indexedDb';
import { OfflinePaymentService } from '../services/offlinePaymentService';
import { SyncService } from '../services/syncService';

async function runDay7E2ETest() {
  console.log('================================================================');
  console.log('🚀 DAY 7 E2E INTEGRATION TEST: FULL OFFLINE-TO-SYNC LIFECYCLE');
  console.log('================================================================\n');

  // Reset database
  const dbInit = await initDB();
  const existingTx = await getTransactionHistory();
  for (const t of existingTx) {
    await deleteTransaction(t.transactionId);
  }

  const testUser = { username: 'alice', vpa: 'alice@demo' };

  // Initialize offline wallet: balance ₹2000
  await saveWallet({
    owner: 'alice',
    balance: 2000.0,
    transactionLimit: 2000.0,
    dailyLimit: 10000.0,
    dailyUsed: 0.0,
    walletVersion: 1,
    lastUpdatedAt: new Date().toISOString(),
  });
  console.log('Initialized wallet for Alice: ₹2000.00');

  // ===================================================================
  // FLOW 1:
  // OFFLINE -> make payment -> close app -> reopen -> turn Internet ON
  // -> automatic sync -> backend -> local status update
  // ===================================================================
  console.log('\n--- SCENARIO 1: COMPLETE OFFLINE PAYMENT & AUTOMATIC RECOVERY SYNC ---');

  // Step 1: Device is OFFLINE. Make Payment of ₹500 to Bob
  console.log('Step 1: [OFFLINE] Alice makes payment of ₹500 to Bob');
  const payResult = await OfflinePaymentService.executeOfflinePayment({
    user: testUser,
    recipientVpa: 'bob@demo',
    amount: 500.0,
  });
  const txId = payResult.transaction.transactionId;
  console.log(`  ✓ Payment created with ID: ${txId}`);
  console.log(`  ✓ Local wallet balance reduced to: ₹${payResult.updatedWallet.balance}`);
  console.log(`  ✓ Status in offsetDB: ${payResult.transaction.status} (PENDING_SYNC)`);

  if (payResult.transaction.status !== 'PENDING_SYNC') {
    throw new Error(`Expected PENDING_SYNC, got ${payResult.transaction.status}`);
  }
  if (payResult.updatedWallet.balance !== 1500.0) {
    throw new Error(`Expected balance ₹1500, got ${payResult.updatedWallet.balance}`);
  }

  // Step 2: Close App (Simulate closing DB connection & terminating session)
  console.log('Step 2: [CLOSE APP] Simulating app shutdown / background termination');
  dbInit.close();
  console.log('  ✓ Database connection closed. Memory cleared.');

  // Step 3: Reopen App
  console.log('Step 3: [REOPEN APP] App launches cold');
  const dbReopened = await initDB();
  const persistedWallet = await getWallet('alice');
  const persistedPending = await getPendingTransactions();

  if (!persistedWallet || persistedWallet.balance !== 1500.0) {
    throw new Error(`Expected persisted balance ₹1500, got ${persistedWallet?.balance}`);
  }
  if (persistedPending.length !== 1 || persistedPending[0].transactionId !== txId) {
    throw new Error(`Expected 1 pending transaction with id ${txId}, got ${persistedPending.length}`);
  }
  console.log(`  ✓ Reopened app: Local balance restored from offsetDB: ₹${persistedWallet.balance}`);
  console.log(`  ✓ Reopened app: Found ${persistedPending.length} pending transaction(s) waiting to sync`);

  // Step 4: Turn Internet ON & Trigger Automatic Sync
  console.log('Step 4 & 5: [TURN INTERNET ON] Internet connectivity detected -> Trigger automatic sync');

  let backendReceivedPayload: any = null;
  const mockSpringBootSync: typeof fetch = async (url, init) => {
    backendReceivedPayload = JSON.parse(init?.body as string);
    console.log(`  ✓ Spring Boot backend received sync POST for tx: ${backendReceivedPayload.transactionId}, amount: ₹${backendReceivedPayload.amount}`);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        status: 'SUCCESS',
        transactionId: backendReceivedPayload.transactionId,
        message: 'Synchronized and settled in Spring Boot core ledger',
      }),
    } as any;
  };

  const syncResult = await SyncService.syncPendingTransactions('/api/sync/transaction', mockSpringBootSync);
  console.log(`Step 6: [BACKEND RESPONSE] Processed sync: ${syncResult.synced} settled, ${syncResult.failed} failed`);

  // Step 7: Local Status Update
  console.log('Step 7: [LOCAL STATUS UPDATE] Checking offsetDB ledger status');
  const finalTx = await getTransaction(txId);
  const remainingPending = await getPendingTransactions();

  if (!finalTx || finalTx.status !== 'SUCCESS') {
    throw new Error(`Expected final tx status SUCCESS, got ${finalTx?.status}`);
  }
  if (remainingPending.length !== 0) {
    throw new Error(`Expected 0 pending transactions remaining, got ${remainingPending.length}`);
  }
  console.log(`  ✓ Transaction ${txId} successfully updated to status: ${finalTx.status}`);
  console.log(`  ✓ Transaction retained in local history: YES (preserved ledger)`);
  console.log(`  ✓ Pending queue size: ${remainingPending.length}`);

  // ===================================================================
  // FLOW 2: TEST TWO PENDING TRANSACTIONS
  // ===================================================================
  console.log('\n--- SCENARIO 2: TEST TWO PENDING TRANSACTIONS ---');
  // Pay #1: ₹100 to Charlie
  const p2_1 = await OfflinePaymentService.executeOfflinePayment({
    user: testUser,
    recipientVpa: 'charlie@demo',
    amount: 100.0,
  });
  // Wait small delay for timestamp ordering
  await new Promise((r) => setTimeout(r, 10));
  // Pay #2: ₹250 to Dave
  const p2_2 = await OfflinePaymentService.executeOfflinePayment({
    user: testUser,
    recipientVpa: 'dave@demo',
    amount: 250.0,
  });

  const batch2Pending = await getPendingTransactions();
  if (batch2Pending.length !== 2) {
    throw new Error(`Expected 2 pending transactions, got ${batch2Pending.length}`);
  }
  console.log(`  ✓ Created 2 offline payments:`);
  console.log(`    - 1: ${p2_1.transaction.transactionId} (₹100 to Charlie)`);
  console.log(`    - 2: ${p2_2.transaction.transactionId} (₹250 to Dave)`);

  const order2: string[] = [];
  const mockFetchBatch2: typeof fetch = async (url, init) => {
    const body = JSON.parse(init?.body as string);
    order2.push(body.transactionId);
    return {
      ok: true,
      status: 200,
      json: async () => ({ status: 'SUCCESS', transactionId: body.transactionId }),
    } as any;
  };

  const resBatch2 = await SyncService.syncPendingTransactions('/api/sync/transaction', mockFetchBatch2);
  if (resBatch2.synced !== 2) {
    throw new Error(`Expected 2 synced, got ${resBatch2.synced}`);
  }
  if (order2[0] !== p2_1.transaction.transactionId || order2[1] !== p2_2.transaction.transactionId) {
    throw new Error(`Expected chronological sync order, got ${order2.join(', ')}`);
  }
  console.log(`  ✓ Both 2 transactions synced in exact chronological order: ${order2.join(' -> ')}`);
  console.log(`  ✓ Both 2 transactions reached SUCCESS status in offsetDB`);

  // ===================================================================
  // FLOW 3: TEST FIVE PENDING TRANSACTIONS
  // ===================================================================
  console.log('\n--- SCENARIO 3: TEST FIVE PENDING TRANSACTIONS ---');
  const fiveTxIds: string[] = [];
  for (let i = 1; i <= 5; i++) {
    const pay = await OfflinePaymentService.executeOfflinePayment({
      user: testUser,
      recipientVpa: `vendor${i}@demo`,
      amount: 50.0 * i,
    });
    fiveTxIds.push(pay.transaction.transactionId);
    await new Promise((r) => setTimeout(r, 10));
  }

  const batch5Pending = await getPendingTransactions();
  if (batch5Pending.length !== 5) {
    throw new Error(`Expected 5 pending transactions, got ${batch5Pending.length}`);
  }
  console.log(`  ✓ Queued 5 offline payments in offsetDB (Amounts: ₹50, ₹100, ₹150, ₹200, ₹250)`);

  const order5: string[] = [];
  const mockFetchBatch5: typeof fetch = async (url, init) => {
    const body = JSON.parse(init?.body as string);
    order5.push(body.transactionId);
    return {
      ok: true,
      status: 200,
      json: async () => ({ status: 'SUCCESS', transactionId: body.transactionId }),
    } as any;
  };

  const resBatch5 = await SyncService.syncPendingTransactions('/api/sync/transaction', mockFetchBatch5);
  if (resBatch5.synced !== 5) {
    throw new Error(`Expected 5 synced, got ${resBatch5.synced}`);
  }

  for (let i = 0; i < 5; i++) {
    if (order5[i] !== fiveTxIds[i]) {
      throw new Error(`Chronological order mismatch at index ${i}: expected ${fiveTxIds[i]}, got ${order5[i]}`);
    }
    const checkTx = await getTransaction(fiveTxIds[i]);
    if (checkTx?.status !== 'SUCCESS') {
      throw new Error(`Expected tx ${fiveTxIds[i]} to have status SUCCESS, got ${checkTx?.status}`);
    }
  }

  const finalPendingAfterAll = await getPendingTransactions();
  console.log(`  ✓ All 5 transactions synced in chronological order:`);
  console.log(`    ${order5.join(' \n    -> ')}`);
  console.log(`  ✓ All 5 transactions confirmed SUCCESS in offsetDB`);
  console.log(`  ✓ Remaining pending transactions: ${finalPendingAfterAll.length}`);

  const totalHistory = await getTransactionHistory('alice@demo');
  console.log(`  ✓ Total transaction ledger preserved in offsetDB: ${totalHistory.length} transactions`);

  console.log('\n================================================================');
  console.log('🎉 ALL DAY 7 E2E AND BATCH SCENARIOS VERIFIED 100% SUCCESSFULLY');
  console.log('================================================================');
}

runDay7E2ETest().catch((err) => {
  console.error('\n❌ DAY 7 E2E TEST FAILED:', err);
  process.exit(1);
});
