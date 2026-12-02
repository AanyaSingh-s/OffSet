import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  ArrowDownLeft,
  Wallet,
  RefreshCw,
  UploadCloud,
  CheckCircle2,
  Clock,
  AlertTriangle
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNetwork } from '../context/NetworkContext';
import { AccountService, WalletService, TransactionService } from '../services/api';
import {
  getWallet,
  saveWallet,
  LocalWallet,
  getTransactionHistory,
  OffSetTransaction
} from '../services/indexedDb';
import { SyncService, SyncState } from '../services/syncService';

export const Home: React.FC = () => {
  const { user } = useAuth();
  const { isOnline, syncNow, toggleSimulatedOffline } = useNetwork();
  const [wallet, setWallet] = useState<LocalWallet | null>(null);
  const [bankBalance, setBankBalance] = useState<number | null>(null);
  const [recentTxs, setRecentTxs] = useState<OffSetTransaction[]>([]);
  const [pendingTxs, setPendingTxs] = useState<OffSetTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncState, setSyncState] = useState<SyncState>(SyncService.getState());

  const isReceived = (receiver: string) => {
    if (!user) return false;
    const r = (receiver || '').toLowerCase();
    const u = (user.username || '').toLowerCase();
    const v = (user.vpa || '').toLowerCase();
    return r === v || r === u || (u && r.startsWith(u + '@'));
  };

  const loadDashboard = async () => {
    if (!user?.username) return;
    setLoading(true);
    try {
      if (isOnline) {
        try {
          await SyncService.pullAndSyncIncoming(user.vpa || user.username);
        } catch {
          // non-fatal
        }

        try {
          const [walletData, accounts] = await Promise.all([
            WalletService.getWallet(),
            AccountService.list().catch(() => []),
          ]);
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
          setWallet(cached);

          if (Array.isArray(accounts) && accounts.length > 0) {
            setBankBalance(Number(accounts[0].balance));
          }
        } catch (e) {
          console.warn('Backend unavailable, reading wallet from offsetDB:', e);
        }
      }

      if (!isOnline || !wallet) {
        const local = await getWallet(user.username);
        if (local) setWallet(local);
      }

      const localHistory = await getTransactionHistory();
      // Also merge remote transactions if local is empty while online
      if (localHistory.length === 0 && isOnline) {
        try {
          const remote = await TransactionService.list(user.vpa || user.username);
          const mapped: OffSetTransaction[] = (remote || []).map((rx: any) => ({
            transactionId: rx.packetHash || `srv_${rx.id}`,
            sender: rx.senderVpa,
            receiver: rx.receiverVpa,
            amount: Number(rx.amount),
            nonce: rx.nonce || rx.packetHash || `srv_${rx.id}`,
            createdAt: rx.signedAt || rx.settledAt || new Date().toISOString(),
            status: rx.status === 'SETTLED' ? 'SUCCESS' : rx.status === 'FLAGGED' ? 'FRAUD_FLAGGED' : 'FAILED',
            syncAttempts: 1,
            lastSyncAttempt: rx.settledAt || null,
          }));
          setRecentTxs(mapped.slice(0, 6));
          setPendingTxs([]);
        } catch {
          setRecentTxs([]);
          setPendingTxs([]);
        }
      } else {
        setRecentTxs(localHistory.slice(0, 6));
        setPendingTxs(
          localHistory.filter(
            (tx) =>
              tx.status === 'PENDING_SYNC' &&
              (tx.sender.toLowerCase() === (user.vpa || '').toLowerCase() ||
                tx.sender.toLowerCase() === user.username.toLowerCase())
          )
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [user, isOnline]);

  useEffect(() => {
    const unsubscribe = SyncService.subscribe((state) => {
      setSyncState(state);
      loadDashboard();
    });
    return () => unsubscribe();
  }, [user, isOnline]);

  const offlineBalance = wallet?.balance != null ? Number(wallet.balance) : 0;
  const totalWalletBalance = bankBalance != null ? bankBalance : offlineBalance;
  const remainingDaily = wallet ? Math.max(0, Number(wallet.dailyLimit) - Number(wallet.dailyUsed || 0)) : 10000;
  const pendingTotalAmount = pendingTxs.reduce((acc, tx) => acc + Number(tx.amount || 0), 0);

  const formatLastSynced = (iso: string | null) => {
    if (!iso) return 'Not synced yet';
    try {
      const d = new Date(iso);
      return d.toLocaleString([], {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const renderStatus = (status: string) => {
    if (status === 'SUCCESS' || status === 'SETTLED') {
      return (
        <span className="status-label status-success">
          <CheckCircle2 size={12} />
          <span>Settled</span>
        </span>
      );
    }
    if (status === 'PENDING_SYNC' || status === 'SYNCING') {
      return (
        <span className="status-label status-warning">
          <Clock size={12} />
          <span>{status === 'SYNCING' ? 'Syncing' : 'Pending Sync'}</span>
        </span>
      );
    }
    return (
      <span className="status-label status-error">
        <AlertTriangle size={12} />
        <span>{status === 'FRAUD_FLAGGED' ? 'Flagged' : 'Failed'}</span>
      </span>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header Row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 className="page-title">Overview</h2>
          <p className="text-secondary">
            Account: <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{user?.vpa || user?.username}</span>
            {wallet?.walletVersion ? ` • Wallet v${wallet.walletVersion}` : ''}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={loadDashboard}
            className="btn btn-secondary btn-sm"
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spinner' : ''} />
            <span>Refresh</span>
          </button>
          <Link to="/scan" className="btn btn-primary btn-sm">
            <ArrowUpRight size={14} />
            <span>Send Money</span>
          </Link>
        </div>
      </div>

      {/* 4 Rectangular Metric Cards */}
      <div className="metrics-grid">
        <div className="card-compact">
          <div className="text-secondary" style={{ marginBottom: '8px' }}>Total wallet balance</div>
          <div className="amount-display">₹{totalWalletBalance.toFixed(2)}</div>
          <div className="text-secondary" style={{ marginTop: '8px' }}>
            {bankBalance != null ? 'Core linked bank account' : 'Cached local ledger'}
          </div>
        </div>

        <div className="card-compact">
          <div className="text-secondary" style={{ marginBottom: '8px' }}>Available offline balance</div>
          <div className="amount-display">₹{offlineBalance.toFixed(2)}</div>
          <div className="text-secondary" style={{ marginTop: '8px' }}>
            Remaining daily limit: ₹{remainingDaily.toFixed(2)}
          </div>
        </div>

        <div className="card-compact">
          <div className="text-secondary" style={{ marginBottom: '8px' }}>Pending synchronization</div>
          <div className="amount-display" style={{ color: pendingTxs.length > 0 ? 'var(--warning)' : 'var(--text-primary)' }}>
            {pendingTxs.length}
          </div>
          <div className="text-secondary" style={{ marginTop: '8px' }}>
            {pendingTxs.length > 0
              ? `₹${pendingTotalAmount.toFixed(2)} queued locally`
              : 'All local payments settled'}
          </div>
        </div>

        <div className="card-compact">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span className="text-secondary">Connectivity status</span>
            <span className={`status-label ${isOnline ? 'status-success' : 'status-warning'}`}>
              <span className="status-dot" style={{ backgroundColor: isOnline ? 'var(--success)' : 'var(--warning)' }} />
              <span>{isOnline ? 'Online' : 'Offline'}</span>
            </span>
          </div>
          <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '8px' }}>
            {syncState.isSyncing ? 'Synchronizing...' : isOnline ? 'Ready for settlement' : 'Local capture active'}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <span className="text-secondary">Last: {formatLastSynced(syncState.lastSyncedAt)}</span>
            <button
              type="button"
              onClick={toggleSimulatedOffline}
              className="btn btn-secondary btn-sm"
              style={{ height: '26px', padding: '0 8px', fontSize: '11px' }}
            >
              {isOnline ? 'Go Offline' : 'Go Online'}
            </button>
          </div>
        </div>
      </div>

      {/* Quick Payment Actions + Sync Bar */}
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div className="section-title">Quick actions</div>
          <div className="text-secondary">
            Initiate online or offline QR transfers, fund via Razorpay, or synchronize queued transactions.
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <Link to="/scan" className="btn btn-primary btn-sm">
            <ArrowUpRight size={14} />
            <span>Send Money</span>
          </Link>
          <Link to="/receive" className="btn btn-secondary btn-sm">
            <ArrowDownLeft size={14} />
            <span>Receive Money</span>
          </Link>
          <Link to="/wallet?tab=add-funds" className="btn btn-secondary btn-sm">
            <Wallet size={14} />
            <span>Add Funds (Razorpay)</span>
          </Link>
          {isOnline && (
            <button
              type="button"
              onClick={() => syncNow()}
              disabled={syncState.isSyncing}
              className="btn btn-secondary btn-sm"
            >
              <UploadCloud size={14} />
              <span>{syncState.isSyncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Recent Transactions Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{
          padding: '16px 20px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <div>
            <h3 className="section-title">Recent transactions</h3>
            <div className="text-secondary">Latest activity across offsetDB and server settlement ledger</div>
          </div>
          <Link to="/transactions" className="btn btn-secondary btn-sm">
            View all
          </Link>
        </div>

        {recentTxs.length === 0 ? (
          <div style={{ padding: '32px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>No transactions recorded</div>
            <div className="text-secondary" style={{ marginTop: '4px' }}>
              Send an online or offline payment, or add funds via Razorpay to populate the ledger.
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date & Time</th>
                  <th>Counterparty</th>
                  <th>Direction</th>
                  <th>Status</th>
                  <th className="align-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {recentTxs.map((tx) => {
                  const received = isReceived(tx.receiver);
                  return (
                    <tr key={tx.transactionId}>
                      <td className="tabular-nums" style={{ color: 'var(--text-secondary)', fontSize: '12px', whiteSpace: 'nowrap' }}>
                        {new Date(tx.createdAt).toLocaleString([], {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>
                          {received ? tx.sender : tx.receiver}
                        </div>
                        <div className="text-secondary" style={{ fontFamily: 'monospace' }}>
                          {tx.transactionId.slice(0, 18)}
                        </div>
                      </td>
                      <td>
                        <span className="text-secondary" style={{ fontWeight: 500 }}>
                          {received ? 'Credit' : 'Debit'}
                        </span>
                      </td>
                      <td>{renderStatus(tx.status)}</td>
                      <td
                        className="align-right tabular-nums"
                        style={{
                          fontWeight: 600,
                          color: received ? 'var(--success)' : 'var(--text-primary)'
                        }}
                      >
                        {received ? '+' : '-'}₹{Number(tx.amount).toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
