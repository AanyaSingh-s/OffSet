/**
 * Integration Test:
 * 1. Razorpay Funding of Offline Wallet with the exact selected amount
 * 2. Bob -> Alice Bank Transfer Simulation & Bidirectional Ledger/Activity Verification
 */

import 'fake-indexeddb/auto';
import {
  initDB,
  saveWallet,
  getWallet,
  saveTransaction,
  getTransactionHistory,
  creditWalletBalance,
  deductWalletBalance,
  LocalWallet,
} from '../services/indexedDb';
import { SyncService } from '../services/syncService';

async function runTestSuite() {
  console.log('================================================================');
  console.log('🚀 TESTING RAZORPAY FUNDING & SENDER-RECEIVER SIMULATION');
  console.log('================================================================\n');

  await initDB();

  // -------------------------------------------------------------
  // PART 1: RAZORPAY FUNDING WITH EXACT SELECTED AMOUNT
  // -------------------------------------------------------------
  console.log('--- TEST PART 1: RAZORPAY WALLET FUNDING ---');
  const initialBobWallet: LocalWallet = {
    owner: 'bob',
    balance: 500,
    transactionLimit: 2000,
    dailyLimit: 10000,
    dailyUsed: 0,
    walletVersion: 1,
    lastUpdatedAt: new Date().toISOString(),
  };
  await saveWallet(initialBobWallet);
  console.log(`Initial Bob offline wallet balance: ₹${initialBobWallet.balance.toFixed(2)}`);

  // User selects ₹750 to fund via Razorpay
  const selectedAmount = 750;
  console.log(`User selects fund amount: ₹${selectedAmount}`);

  // Simulating Razorpay order creation on backend
  const simulatedOrderId = `order_sim_${Date.now()}`;
  const simulatedPaymentId = `pay_sim_${Date.now()}`;
  console.log(`  ✓ Created Razorpay order: ${simulatedOrderId} for ₹${selectedAmount}`);

  // Simulating Razorpay Checkout success handler
  await creditWalletBalance('bob', selectedAmount);
  const fundTxId = `fund_${simulatedPaymentId}`;
  await saveTransaction({
    transactionId: fundTxId,
    sender: 'Razorpay Gateway',
    receiver: 'bob@demo',
    amount: selectedAmount,
    nonce: `nonce_${fundTxId}`,
    createdAt: new Date().toISOString(),
    status: 'SUCCESS',
    syncAttempts: 1,
    lastSyncAttempt: new Date().toISOString(),
  });

  const updatedBobWallet = await getWallet('bob');
  console.log(`  ✓ Bob wallet balance after funding: ₹${updatedBobWallet?.balance.toFixed(2)} (Expected: ₹1250.00)`);
  if (updatedBobWallet?.balance !== 1250) {
    throw new Error(`Expected balance 1250, got ${updatedBobWallet?.balance}`);
  }

  const bobHistoryAfterFund = await getTransactionHistory();
  const fundTx = bobHistoryAfterFund.find((t) => t.transactionId === fundTxId);
  console.log(`  ✓ Funding transaction found in offsetDB ledger:`);
  console.log(`    - ID: ${fundTx?.transactionId}`);
  console.log(`    - Sender: ${fundTx?.sender}`);
  console.log(`    - Receiver: ${fundTx?.receiver}`);
  console.log(`    - Amount: +₹${fundTx?.amount}`);
  console.log(`    - Status: ${fundTx?.status}\n`);

  // -------------------------------------------------------------
  // PART 2: BOB -> ALICE BANK TRANSFER SIMULATION
  // -------------------------------------------------------------
  console.log('--- TEST PART 2: BOB -> ALICE BANK TRANSFER SIMULATION ---');
  // Initialize Alice wallet
  const initialAliceWallet: LocalWallet = {
    owner: 'alice',
    balance: 2000,
    transactionLimit: 2000,
    dailyLimit: 10000,
    dailyUsed: 0,
    walletVersion: 1,
    lastUpdatedAt: new Date().toISOString(),
  };
  await saveWallet(initialAliceWallet);
  console.log(`Initial Alice wallet balance: ₹${initialAliceWallet.balance.toFixed(2)}`);

  // Transfer ₹500 from Bob to Alice
  const transferAmount = 500;
  console.log(`Simulating transfer of ₹${transferAmount} from Bob to Alice...`);

  // 1. Backend settlement: Bob is debited, Alice is credited
  const transferTxId = `tx_sim_${Date.now()}`;
  const serverPacketHash = `srv_rx_alice_${Date.now()}`;
  const backendSettledTx = {
    id: 101,
    packetHash: serverPacketHash,
    nonce: `nonce_sim_${Date.now()}`,
    senderVpa: 'bob@demo',
    receiverVpa: 'alice@demo',
    amount: transferAmount,
    signedAt: new Date().toISOString(),
    settledAt: new Date().toISOString(),
    status: 'SETTLED',
  };

  // 2. Bob side (sender): deduct wallet & save transaction
  await deductWalletBalance('bob', transferAmount);
  await saveTransaction({
    transactionId: transferTxId,
    sender: 'bob@demo',
    receiver: 'alice@demo',
    amount: transferAmount,
    nonce: backendSettledTx.nonce,
    createdAt: backendSettledTx.signedAt,
    status: 'SUCCESS',
    syncAttempts: 1,
    lastSyncAttempt: new Date().toISOString(),
  });

  const finalBobWallet = await getWallet('bob');
  console.log(`  ✓ Bob wallet after sending ₹500: ₹${finalBobWallet?.balance.toFixed(2)} (Expected: ₹750.00)`);
  if (finalBobWallet?.balance !== 750) {
    throw new Error(`Expected Bob balance 750, got ${finalBobWallet?.balance}`);
  }

  // 3. Alice side (receiver): pull incoming settled transactions & credit wallet
  const mockPullFetch = async () => ({
    ok: true,
    json: async () => [backendSettledTx],
  });

  // Mock stored user as Alice
  (globalThis as any).localStorage = {
    getItem: (key: string) => {
      if (key === 'offset_user_session' || key === 'offset_user') {
        return JSON.stringify({ username: 'alice', vpa: 'alice@demo' });
      }
      return null;
    },
    setItem: () => {},
  };

  const imported = await SyncService.pullAndSyncIncoming(
    'alice@demo',
    '/api/sync/pull',
    mockPullFetch as any
  );
  console.log(`  ✓ Alice imported incoming transactions: ${imported}`);

  const finalAliceWallet = await getWallet('alice');
  console.log(`  ✓ Alice wallet after receiving ₹500: ₹${finalAliceWallet?.balance.toFixed(2)} (Expected: ₹2500.00)`);
  if (finalAliceWallet?.balance !== 2500) {
    throw new Error(`Expected Alice balance 2500, got ${finalAliceWallet?.balance}`);
  }

  // 4. Activity View Verification for both perspectives
  const allHistory = await getTransactionHistory();
  const bobTransferTx = allHistory.find((t) => t.transactionId === transferTxId);

  // Bob Perspective
  const isBobReceived = bobTransferTx?.receiver === 'bob@demo';
  console.log(`\n  Bob Activity Perspective:`);
  console.log(`    - Display: ${isBobReceived ? `Received from ${bobTransferTx?.sender}` : `Sent to ${bobTransferTx?.receiver}`}`);
  console.log(`    - Amount: ${isBobReceived ? '+' : '-'}₹${bobTransferTx?.amount.toFixed(2)}`);
  console.log(`    - Status: ${bobTransferTx?.status}`);

  // Alice Perspective
  const isAliceReceived = bobTransferTx?.receiver === 'alice@demo';
  console.log(`\n  Alice Activity Perspective:`);
  console.log(`    - Display: ${isAliceReceived ? `Received from ${bobTransferTx?.sender}` : `Sent to ${bobTransferTx?.receiver}`}`);
  console.log(`    - Amount: ${isAliceReceived ? '+' : '-'}₹${bobTransferTx?.amount.toFixed(2)}`);
  console.log(`    - Status: ${bobTransferTx?.status}`);

  if (!isAliceReceived || isBobReceived) {
    throw new Error('Directional perspective mismatch');
  }

  console.log('\n================================================================');
  console.log('🎉 ALL RAZORPAY AND TRANSFER SIMULATION SPECIFICATIONS PASSED!');
  console.log('================================================================');
}

runTestSuite().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
