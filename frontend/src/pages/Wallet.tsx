import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNetwork } from '../context/NetworkContext';
import {
  getWallet,
  saveWallet,
  creditWalletBalance,
  saveTransaction,
  getTransactionHistory,
  LocalWallet,
  OffSetTransaction
} from '../services/indexedDb';
import { WalletService } from '../services/api';
import { SyncService, SyncState } from '../services/syncService';
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowDownCircle,
  ShieldCheck,
  CreditCard,
  Lock,
  Receipt,
  UploadCloud
} from 'lucide-react';

type WalletTab = 'wallet' | 'add-funds' | 'sync';

type RazorpayFlowStep =
  | 'idle'
  | 'creating_order'
  | 'checkout_open'
  | 'verifying_signature'
  | 'credited';

interface RazorpayOrderDetails {
  orderId: string;
  keyId: string;
  currency: string;
  amountPaise: number;
  amountInr: number;
  receipt?: string;
}

interface RazorpayReceiptDetails {
  orderId: string;
  paymentId: string;
  amountInr: number;
  keyId: string;
  timestamp: string;
  mode: 'RAZORPAY' | 'SANDBOX_FALLBACK';
}

export const Wallet: React.FC = () => {
  const { user } = useAuth();
  const { isOnline, syncNow } = useNetwork();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<WalletTab>(
    initialTabParam === 'add-funds' || initialTabParam === 'sync' ? initialTabParam : 'wallet'
  );

  const [wallet, setWallet] = useState<any>(null);
  const [limits, setLimits] = useState<any>(null);
  const [dataOrigin, setDataOrigin] = useState<string>('Cached local store');
  const [fundingMode, setFundingMode] = useState<'RAZORPAY' | 'MOCK'>('MOCK');
  const [razorpayConfig, setRazorpayConfig] = useState<{
    enabled: boolean;
    mode: string;
    keyId: string | null;
    currency: string;
  } | null>(null);

  const [syncState, setSyncState] = useState<SyncState>(SyncService.getState());
  const [localTxs, setLocalTxs] = useState<OffSetTransaction[]>([]);
  const [lastSyncSummary, setLastSyncSummary] = useState<string>('No manual run this session');

  const [fundAmount, setFundAmount] = useState('500');
  const [funding, setFunding] = useState(false);
  const [rzpStep, setRzpStep] = useState<RazorpayFlowStep>('idle');
  const [activeOrder, setActiveOrder] = useState<RazorpayOrderDetails | null>(null);
  const [sandboxOrder, setSandboxOrder] = useState<RazorpayOrderDetails | null>(null);
  const [sandboxMethod, setSandboxMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [lastReceipt, setLastReceipt] = useState<RazorpayReceiptDetails | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'add-funds' || t === 'sync' || t === 'wallet') {
      setActiveTab(t);
    }
  }, [searchParams]);

  const handleTabChange = (tab: WalletTab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'wallet' ? {} : { tab });
  };

  const loadWalletDetails = async () => {
    if (!user?.username) return;
    try {
      const txs = await getTransactionHistory();
      setLocalTxs(txs);

      if (isOnline) {
        try {
          const [walletData, limitsData, fundingCfg] = await Promise.all([
            WalletService.getWallet(),
            WalletService.getLimits(),
            WalletService.fundingConfig().catch(() => ({
              mode: 'MOCK' as const,
              enabled: false,
              keyId: null,
              currency: 'INR',
            })),
          ]);
          setWallet(walletData);
          setLimits(limitsData);
          setRazorpayConfig(fundingCfg);
          setFundingMode(fundingCfg.mode === 'RAZORPAY' ? 'RAZORPAY' : 'MOCK');
          setDataOrigin(
            `Server data, updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
          );

          const cached: LocalWallet = {
            owner: user.username,
            balance: Number(walletData.balance),
            transactionLimit: Number(walletData.transactionLimit),
            dailyLimit: Number(walletData.dailyLimit),
            dailyUsed: Number(walletData.dailyUsed || 0),
            dailyUsageDate: walletData.dailyUsageDate,
            walletVersion: Number(walletData.walletVersion),
            lastUpdatedAt: new Date().toISOString(),
          };
          await saveWallet(cached);
          return;
        } catch (e) {
          console.warn('Backend unavailable, reading wallet from offsetDB:', e);
        }
      }

      const local = await getWallet(user.username);
      if (local) {
        setWallet(local);
        setLimits({
          transactionLimit: local.transactionLimit,
          dailyLimit: local.dailyLimit,
          dailyUsed: local.dailyUsed,
          dailyRemaining: Math.max(0, local.dailyLimit - local.dailyUsed),
        });
        setDataOrigin('Offline store (offsetDB)');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to fetch wallet info');
    }
  };

  useEffect(() => {
    loadWalletDetails();
  }, [user, isOnline]);

  useEffect(() => {
    const unsub = SyncService.subscribe((state) => {
      setSyncState(state);
      getTransactionHistory().then(setLocalTxs).catch(() => {});
    });
    return () => unsub();
  }, []);

  const ensureRazorpayLoaded = (): Promise<void> => {
    return new Promise((resolve, reject) => {
      if (window.Razorpay) {
        resolve();
        return;
      }
      const existing = document.querySelector('script[src*="checkout.razorpay.com"]');
      if (existing) {
        existing.addEventListener('load', () => resolve());
        existing.addEventListener('error', () => reject(new Error('Failed to load Razorpay checkout script')));
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Failed to load Razorpay checkout script'));
      document.body.appendChild(script);
    });
  };

  const confirmAndRecordRazorpay = async (
    order: RazorpayOrderDetails,
    response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string },
    mode: 'RAZORPAY' | 'SANDBOX_FALLBACK'
  ) => {
    setRzpStep('verifying_signature');
    const res = await WalletService.confirmRazorpay({
      razorpayOrderId: response.razorpay_order_id,
      razorpayPaymentId: response.razorpay_payment_id,
      razorpaySignature: response.razorpay_signature,
    });

    const fundTxId = `fund_${response.razorpay_payment_id || Date.now()}`;
    await saveTransaction({
      transactionId: fundTxId,
      sender: 'Razorpay Gateway',
      receiver: user?.vpa || `${user?.username}@demo`,
      amount: Number(order.amountInr),
      nonce: `nonce_${fundTxId}`,
      createdAt: new Date().toISOString(),
      status: 'SUCCESS',
      syncAttempts: 1,
      lastSyncAttempt: new Date().toISOString(),
    });

    if (user?.username) {
      await creditWalletBalance(user.username, Number(order.amountInr));
    }

    setRzpStep('credited');
    setLastReceipt({
      orderId: response.razorpay_order_id,
      paymentId: res.gatewayTransactionId || response.razorpay_payment_id,
      amountInr: Number(order.amountInr),
      keyId: order.keyId,
      timestamp: new Date().toISOString(),
      mode,
    });
    setSuccessMsg(`Funded ₹${Number(order.amountInr).toFixed(2)} via Razorpay (${res.gatewayTransactionId})`);
    await loadWalletDetails();
  };

  const openRazorpayCheckout = async (order: RazorpayOrderDetails): Promise<void> => {
    setRzpStep('checkout_open');

    if (order.orderId.startsWith('order_sim_')) {
      setSandboxOrder(order);
      return;
    }

    await ensureRazorpayLoaded();

    return new Promise((resolve, reject) => {
      if (!window.Razorpay) {
        reject(new Error('Razorpay Checkout script failed to load. Check network / CSP.'));
        return;
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency || 'INR',
        name: 'OffSet Wallet',
        description: `Fund offline wallet ₹${Number(order.amountInr).toFixed(2)}`,
        order_id: order.orderId,
        prefill: {
          name: user?.username,
        },
        theme: { color: '#2457D6' },
        handler: async (response) => {
          try {
            await confirmAndRecordRazorpay(order, response, 'RAZORPAY');
            resolve();
          } catch (err: any) {
            reject(err);
          }
        },
        modal: {
          ondismiss: () => reject(new Error('Razorpay Checkout closed before payment completion')),
        },
      });

      rzp.on('payment.failed', (resp: any) => {
        reject(new Error(resp?.error?.description || 'Razorpay payment failed'));
      });

      rzp.open();
    });
  };

  const handleSandboxPay = async () => {
    if (!sandboxOrder) return;
    const order = sandboxOrder;
    setSandboxOrder(null);
    setFunding(true);
    setErrorMsg(null);
    try {
      const paymentId = `pay_sim_${Date.now()}`;
      const signature = `sig_sim_${sandboxMethod}_${Date.now()}`;
      await confirmAndRecordRazorpay(
        order,
        {
          razorpay_order_id: order.orderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: signature,
        },
        'SANDBOX_FALLBACK'
      );
    } catch (err: any) {
      setRzpStep('idle');
      setErrorMsg(err.message || 'Sandbox payment confirmation failed');
    } finally {
      setFunding(false);
    }
  };

  const handleSandboxCancel = () => {
    setSandboxOrder(null);
    setRzpStep('idle');
    setFunding(false);
    setErrorMsg('Razorpay Checkout cancelled by user');
  };

  const handleFund = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(fundAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      setErrorMsg('Please enter a valid positive amount.');
      return;
    }
    if (!isOnline) {
      setErrorMsg('Funding requires connectivity to charge your bank and credit the offline wallet.');
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);
    setLastReceipt(null);
    setActiveOrder(null);
    setFunding(true);

    try {
      if (fundingMode === 'RAZORPAY') {
        setRzpStep('creating_order');
        const order = await WalletService.createRazorpayOrder(amountNum);
        setActiveOrder(order);
        await openRazorpayCheckout(order);
        if (order.orderId.startsWith('order_sim_')) {
          setFunding(false);
        }
      } else {
        const res = await WalletService.fund(amountNum);
        const fundTxId = `fund_mock_${Date.now()}`;
        await saveTransaction({
          transactionId: fundTxId,
          sender: 'Mock Gateway',
          receiver: user?.vpa || `${user?.username}@demo`,
          amount: amountNum,
          nonce: `nonce_${fundTxId}`,
          createdAt: new Date().toISOString(),
          status: 'SUCCESS',
          syncAttempts: 1,
          lastSyncAttempt: new Date().toISOString(),
        });
        if (user?.username) {
          await creditWalletBalance(user.username, amountNum);
        }
        setSuccessMsg(`Funded ₹${amountNum.toFixed(2)} via Mock Gateway (${res.gatewayTransactionId})`);
        await loadWalletDetails();
      }
    } catch (err: any) {
      setRzpStep('idle');
      setErrorMsg(err.message || 'Funding failed');
    } finally {
      setFunding(false);
    }
  };

  const handleManualSync = async () => {
    try {
      const res = await syncNow();
      setLastSyncSummary(`${res.synced} settled, ${res.failed} failed`);
      await loadWalletDetails();
    } catch (err: any) {
      setLastSyncSummary(err.message || 'Sync failed');
    }
  };

  const balanceNum = wallet?.balance != null ? Number(wallet.balance) : 0;
  const txLimitNum = limits?.transactionLimit != null ? Number(limits.transactionLimit) : 2000;
  const dailyLimitNum = limits?.dailyLimit != null ? Number(limits.dailyLimit) : 10000;
  const dailyUsedNum = limits?.dailyUsed != null ? Number(limits.dailyUsed) : 0;
  const dailyRemainingNum = limits?.dailyRemaining != null
    ? Number(limits.dailyRemaining)
    : Math.max(0, dailyLimitNum - dailyUsedNum);
  const dailyUsagePct = dailyLimitNum > 0 ? Math.min(100, (dailyUsedNum / dailyLimitNum) * 100) : 0;

  const pendingTxs = localTxs.filter((t) => t.status === 'PENDING_SYNC');
  const isTestKey = (razorpayConfig?.keyId || '').startsWith('rzp_test_');

  const ctaLabel =
    fundingMode === 'RAZORPAY'
      ? `Fund ₹${fundAmount || '0'} with Razorpay`
      : `Fund Offline Wallet (₹${fundAmount || '0'})`;

  const busyLabel =
    fundingMode === 'RAZORPAY'
      ? rzpStep === 'creating_order'
        ? `Creating Razorpay Order (₹${fundAmount})...`
        : rzpStep === 'checkout_open'
          ? 'Awaiting Razorpay Checkout...'
          : rzpStep === 'verifying_signature'
            ? 'Verifying Razorpay Signature...'
            : `Processing Razorpay ₹${fundAmount}...`
      : `Processing ₹${fundAmount}...`;

  const formatSyncTimestamp = (iso: string | null) => {
    if (!iso) return 'Never';
    try {
      return new Date(iso).toLocaleString([], {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Page Title */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <h2 className="page-title">Offline Wallet</h2>
          <p className="text-secondary">
            Manage offline spending balance, daily safety limits, Razorpay bank top-ups, and sync state
          </p>
        </div>
      </div>

      {/* Underline Tab Bar (Matches Dark Reference Screenshot) */}
      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'wallet' ? 'active' : ''}`}
          onClick={() => handleTabChange('wallet')}
        >
          Wallet
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'add-funds' ? 'active' : ''}`}
          onClick={() => handleTabChange('add-funds')}
        >
          Add funds
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'sync' ? 'active' : ''}`}
          onClick={() => handleTabChange('sync')}
        >
          Sync {pendingTxs.length > 0 ? `(${pendingTxs.length})` : ''}
        </button>
      </div>

      {/* TAB 1: WALLET OVERVIEW (Matches Screenshot 2 Layout) */}
      {activeTab === 'wallet' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Available Offline Balance Card */}
          <div className="card" style={{ borderTop: '2px solid var(--primary)' }}>
            <div className="text-secondary" style={{ marginBottom: '6px' }}>Available offline balance</div>
            <div className="amount-display">₹{balanceNum.toFixed(2)}</div>
            <div className="text-secondary" style={{ marginTop: '8px' }}>
              {dataOrigin} • Wallet v{wallet?.walletVersion || 1}
            </div>
          </div>

          <div className="two-col-grid">
            {/* Limits Card */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 className="section-title">Limits</h3>
                <span className="text-secondary">Resets 00:00 IST</span>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '6px' }}>
                  <span className="text-secondary">Daily allowance used</span>
                  <span className="tabular-nums">
                    <strong style={{ color: 'var(--text-primary)' }}>₹{dailyUsedNum.toFixed(2)}</strong>{' '}
                    <span className="text-secondary">of ₹{dailyLimitNum.toFixed(2)}</span>
                  </span>
                </div>
                <div style={{
                  width: '100%',
                  height: '5px',
                  borderRadius: '3px',
                  backgroundColor: 'var(--bg-surface)',
                  overflow: 'hidden'
                }}>
                  <div style={{
                    width: `${dailyUsagePct}%`,
                    height: '100%',
                    backgroundColor: 'var(--primary)'
                  }} />
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px', paddingTop: '4px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="text-secondary">Per-payment limit</span>
                  <span className="tabular-nums" style={{ fontWeight: 600 }}>₹{txLimitNum.toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="text-secondary">Daily limit</span>
                  <span className="tabular-nums" style={{ fontWeight: 600 }}>₹{dailyLimitNum.toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="text-secondary">Used today</span>
                  <span className="tabular-nums" style={{ fontWeight: 600 }}>₹{dailyUsedNum.toFixed(2)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '8px', borderTop: '1px solid var(--border)' }}>
                  <span className="text-secondary">Remaining today</span>
                  <span className="tabular-nums" style={{ fontWeight: 600, color: 'var(--success)' }}>
                    ₹{dailyRemainingNum.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            {/* Synchronization Card */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 className="section-title">Synchronization</h3>
                <span className={`status-label ${pendingTxs.length > 0 ? 'status-warning' : 'status-success'}`}>
                  <span
                    className="status-dot"
                    style={{ backgroundColor: pendingTxs.length > 0 ? 'var(--warning)' : 'var(--success)' }}
                  />
                  <span>{syncState.isSyncing ? 'Syncing' : pendingTxs.length > 0 ? `${pendingTxs.length} pending` : 'Up to date'}</span>
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="text-secondary">Awaiting sync</span>
                  <span className="tabular-nums" style={{ fontWeight: 600 }}>{pendingTxs.length}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="text-secondary">Last sync</span>
                  <span className="tabular-nums" style={{ fontWeight: 500 }}>{formatSyncTimestamp(syncState.lastSyncedAt)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="text-secondary">Last result</span>
                  <span style={{ fontWeight: 500 }}>{syncState.message || lastSyncSummary}</span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--border)' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleTabChange('add-funds')}
                  style={{ flex: 1 }}
                >
                  Add funds (Razorpay)
                </button>
                {isOnline && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleManualSync}
                    disabled={syncState.isSyncing}
                  >
                    <UploadCloud size={14} />
                    <span>Sync Now</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ADD FUNDS (RAZORPAY GATEWAY) */}
      {activeTab === 'add-funds' && (
        <div className="two-col-grid">
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Gateway Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CreditCard size={18} color="var(--primary)" />
                <h3 className="section-title">
                  {fundingMode === 'RAZORPAY' ? 'Razorpay Wallet Funding' : 'Mock Gateway Funding'}
                </h3>
              </div>
              <span className={`status-label ${fundingMode === 'RAZORPAY' ? 'status-success' : 'status-warning'}`}>
                <span>{fundingMode === 'RAZORPAY' ? (isTestKey ? 'Razorpay Test' : 'Razorpay Live') : 'Mock Mode'}</span>
              </span>
            </div>

            {/* Merchant Key Box */}
            <div style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: '6px',
              padding: '12px',
              fontSize: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 600 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <ShieldCheck size={14} color="var(--primary)" />
                  <span>{fundingMode === 'RAZORPAY' ? 'Razorpay Payment Gateway' : 'Backend Razorpay Inactive'}</span>
                </span>
                <span className="text-secondary">{razorpayConfig?.currency || 'INR'}</span>
              </div>
              {fundingMode === 'RAZORPAY' ? (
                <div className="text-secondary" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px' }}>
                  <span>Key: <code style={{ color: 'var(--text-primary)' }}>{razorpayConfig?.keyId}</code></span>
                  <span>UPI • Cards • NetBanking</span>
                </div>
              ) : (
                <div className="text-secondary">
                  Ensure the Spring Boot server is running on port 8080 with Razorpay enabled.
                </div>
              )}
            </div>

            {successMsg && (
              <div className="alert-banner alert-success">
                <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>{successMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="alert-banner alert-error">
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleFund} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="input-group">
                <label className="input-label" htmlFor="fund-amount">Amount (₹)</label>
                <input
                  id="fund-amount"
                  type="number"
                  step="1"
                  min="1"
                  max={txLimitNum}
                  className="input-field tabular-nums"
                  value={fundAmount}
                  onChange={(e) => setFundAmount(e.target.value)}
                  placeholder="500"
                  disabled={funding}
                />
                <span className="text-secondary tabular-nums">
                  Single-funding limit: ₹{txLimitNum.toFixed(2)}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                {['200', '500', '1000', '2000'].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    className="btn btn-secondary btn-sm tabular-nums"
                    onClick={() => setFundAmount(amt)}
                  >
                    +₹{amt}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-lg"
                style={{ width: '100%' }}
                disabled={funding || !isOnline}
              >
                {funding ? (
                  <>
                    <Loader2 className="spinner" size={16} />
                    <span>{busyLabel}</span>
                  </>
                ) : (
                  <>
                    <ArrowDownCircle size={16} />
                    <span>{ctaLabel}</span>
                  </>
                )}
              </button>

              {fundingMode === 'RAZORPAY' && (
                <div className="text-secondary" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                  <Lock size={12} />
                  <span>Opens Razorpay Checkout ({razorpayConfig?.keyId})</span>
                </div>
              )}
            </form>
          </div>

          {/* Right Column: Live Integration Pipeline & Receipt */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 className="section-title">Razorpay Settlement Pipeline</h3>
                {activeOrder && (
                  <span className="text-secondary" style={{ fontFamily: 'monospace' }}>{activeOrder.orderId}</span>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', textAlign: 'center', fontSize: '12px' }}>
                {[
                  { key: 'creating_order', label: '1. Order API' },
                  { key: 'checkout_open', label: '2. Checkout' },
                  { key: 'verifying_signature', label: '3. Verify Sign' },
                  { key: 'credited', label: '4. Credited' },
                ].map((step, idx) => {
                  const steps = ['creating_order', 'checkout_open', 'verifying_signature', 'credited'];
                  const currentIdx = steps.indexOf(rzpStep);
                  const done = currentIdx !== -1 && (idx < currentIdx || rzpStep === 'credited');
                  const current = currentIdx !== -1 && idx === currentIdx && rzpStep !== 'credited';

                  return (
                    <div
                      key={step.key}
                      style={{
                        padding: '8px 4px',
                        borderRadius: '6px',
                        border: `1px solid ${done ? 'var(--success)' : current ? 'var(--primary)' : 'var(--border)'}`,
                        backgroundColor: done ? 'var(--success-tint)' : current ? 'var(--primary-tint)' : 'var(--bg-surface)',
                        color: done ? 'var(--success)' : current ? 'var(--primary)' : 'var(--text-secondary)',
                        fontWeight: done || current ? 600 : 500
                      }}
                    >
                      {step.label}
                    </div>
                  );
                })}
              </div>

              {activeOrder ? (
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
                  <span>Order: ₹{Number(activeOrder.amountInr).toFixed(2)} ({activeOrder.amountPaise} paise)</span>
                  <span>Receipt: {activeOrder.receipt || 'wal_order'}</span>
                </div>
              ) : (
                <div className="text-secondary">
                  Submitting creates a Razorpay order, launches Checkout, verifies the HMAC-SHA256 signature on Spring Boot, and credits both your bank account and offline wallet.
                </div>
              )}
            </div>

            {lastReceipt && (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                    <Receipt size={15} color="var(--success)" />
                    <span>Razorpay Payment Verified</span>
                  </span>
                  <span className="status-label status-success">HMAC-SHA256 OK</span>
                </div>
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="text-secondary">Amount Funded</span>
                    <strong className="tabular-nums">₹{lastReceipt.amountInr.toFixed(2)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="text-secondary">Order ID</span>
                    <span style={{ fontFamily: 'monospace' }}>{lastReceipt.orderId}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="text-secondary">Payment ID</span>
                    <span style={{ fontFamily: 'monospace' }}>{lastReceipt.paymentId}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="text-secondary">Merchant Key</span>
                    <span style={{ fontFamily: 'monospace' }}>{lastReceipt.keyId}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SYNC */}
      {activeTab === 'sync' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <h3 className="section-title">Synchronization Queue</h3>
              <div className="text-secondary">
                {pendingTxs.length > 0
                  ? `${pendingTxs.length} offline transaction(s) waiting for server settlement`
                  : 'All local transactions are synchronized'}
              </div>
            </div>

            <button
              type="button"
              onClick={handleManualSync}
              disabled={!isOnline || syncState.isSyncing}
              className="btn btn-primary btn-sm"
            >
              <UploadCloud size={14} />
              <span>{syncState.isSyncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '12px' }}>
            <div style={{ padding: '12px', borderRadius: '6px', backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
              <div className="text-secondary">Pending queue</div>
              <div className="tabular-nums" style={{ fontSize: '20px', fontWeight: 600, marginTop: '4px' }}>{pendingTxs.length}</div>
            </div>
            <div style={{ padding: '12px', borderRadius: '6px', backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
              <div className="text-secondary">Last synced</div>
              <div className="tabular-nums" style={{ fontSize: '13px', fontWeight: 600, marginTop: '6px' }}>
                {formatSyncTimestamp(syncState.lastSyncedAt)}
              </div>
            </div>
            <div style={{ padding: '12px', borderRadius: '6px', backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
              <div className="text-secondary">Connectivity</div>
              <div style={{ fontSize: '13px', fontWeight: 600, marginTop: '6px', color: isOnline ? 'var(--success)' : 'var(--warning)' }}>
                {isOnline ? 'Online (Ready)' : 'Offline (Queued)'}
              </div>
            </div>
          </div>

          {pendingTxs.length > 0 && (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Created</th>
                    <th>Recipient</th>
                    <th>Status</th>
                    <th className="align-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingTxs.map((tx) => (
                    <tr key={tx.transactionId}>
                      <td className="tabular-nums text-secondary">{new Date(tx.createdAt).toLocaleTimeString()}</td>
                      <td>{tx.receiver}</td>
                      <td><span className="status-label status-warning">PENDING SYNC</span></td>
                      <td className="align-right tabular-nums" style={{ fontWeight: 600 }}>₹{Number(tx.amount).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Solid Sandbox Fallback Razorpay Checkout Modal */}
      {sandboxOrder && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.55)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
          zIndex: 1000
        }}>
          <div style={{
            width: '100%',
            maxWidth: '380px',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-strong)',
            borderRadius: '8px',
            overflow: 'hidden'
          }}>
            <div style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--primary-fg)',
              padding: '16px 18px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.4px' }}>
                  RAZORPAY CHECKOUT • TEST SANDBOX
                </div>
                <div style={{ fontSize: '16px', fontWeight: 700, marginTop: '2px' }}>
                  OffSet Wallet
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="tabular-nums" style={{ fontSize: '18px', fontWeight: 700 }}>
                  ₹{Number(sandboxOrder.amountInr).toFixed(2)}
                </div>
                <div style={{ fontSize: '11px', fontFamily: 'monospace' }}>
                  {sandboxOrder.orderId}
                </div>
              </div>
            </div>

            <div style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="text-secondary">
                Merchant Key: <code style={{ color: 'var(--text-primary)' }}>{sandboxOrder.keyId}</code>
              </div>

              <div>
                <div className="input-label" style={{ marginBottom: '8px' }}>Select payment method</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {[
                    { id: 'upi', label: 'UPI / QR' },
                    { id: 'card', label: 'Test Card' },
                    { id: 'netbanking', label: 'NetBanking' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSandboxMethod(m.id as 'upi' | 'card' | 'netbanking')}
                      className="btn btn-secondary btn-sm"
                      style={{
                        borderColor: sandboxMethod === m.id ? 'var(--primary)' : undefined,
                        backgroundColor: sandboxMethod === m.id ? 'var(--primary-tint)' : undefined,
                        color: sandboxMethod === m.id ? 'var(--primary)' : undefined
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={handleSandboxCancel}
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSandboxPay}
                  className="btn btn-primary tabular-nums"
                  style={{ flex: 2 }}
                >
                  Pay ₹{Number(sandboxOrder.amountInr).toFixed(2)}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
