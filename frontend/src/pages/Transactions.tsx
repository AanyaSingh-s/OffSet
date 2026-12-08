import React, { useEffect, useState } from 'react';
import { TransactionService, apiRequest } from '../services/api';
import {
  getTransactionHistory,
  saveTransaction,
  creditWalletBalance,
  deductWalletBalance,
  OffSetTransaction
} from '../services/indexedDb';
import { SyncService, SyncState } from '../services/syncService';
import { useNetwork } from '../context/NetworkContext';
import { useAuth } from '../context/AuthContext';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  UploadCloud
} from 'lucide-react';

type FilterTab = 'all' | 'pending' | 'settled' | 'failed';

export const Transactions: React.FC = () => {
  const { isOnline, syncNow } = useNetwork();
  const { user } = useAuth();
  const [remoteTransactions, setRemoteTransactions] = useState<any[]>([]);
  const [localTransactions, setLocalTransactions] = useState<OffSetTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [syncState, setSyncState] = useState<SyncState>(SyncService.getState());
  const [manualSyncMsg, setManualSyncMsg] = useState<string | null>(null);

  // Manual Transfer & Account Sync Simulation
  const [simSender, setSimSender] = useState<string>('bob@demo');
  const [simReceiver, setSimReceiver] = useState<string>('alice@demo');
  const [simAmount, setSimAmount] = useState<string>('500');
  const [simulating, setSimulating] = useState(false);
  const [simResult, setSimResult] = useState<string | null>(null);
  const [simError, setSimError] = useState<string | null>(null);

  const isReceived = (receiver: string) => {
    if (!user) return false;
    const r = (receiver || '').toLowerCase();
    const u = (user.username || '').toLowerCase();
    const v = (user.vpa || '').toLowerCase();
    return r === v || r === u || (u && r.startsWith(u + '@'));
  };

  const loadAllTransactions = async () => {
    setLoading(true);
    try {
      if (isOnline && (user?.vpa || user?.username)) {
        try {
          await SyncService.pullAndSyncIncoming(user.vpa || user.username);
        } catch {
          // ignore
        }
      }

      const local = await getTransactionHistory();
      setLocalTransactions(local);

      if (isOnline) {
        try {
          const remote = await TransactionService.list(user?.vpa || user?.username);
          setRemoteTransactions(remote);
        } catch (e) {
          console.warn('Backend unavailable, showing offsetDB store:', e);
        }
      }
    } catch (err) {
      console.error('Failed to load transactions from offsetDB:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllTransactions();
    const unsubscribe = SyncService.subscribe((state) => {
      setSyncState(state);
      loadAllTransactions();
    });
    return () => unsubscribe();
  }, [isOnline, user]);

  const handleManualSync = async () => {
    setManualSyncMsg(null);
    try {
      const res = await syncNow();
      setManualSyncMsg(`Sync finished: ${res.synced} settled, ${res.duplicates} duplicates, ${res.failed} retried.`);
      await loadAllTransactions();
    } catch (err: any) {
      setManualSyncMsg(`Sync error: ${err.message}`);
    }
  };

  const handleSimulateTransfer = async () => {
    if (!isOnline) {
      setSimError('Simulation requires network connection to settle core accounts.');
      return;
    }
    const amt = parseFloat(simAmount);
    if (isNaN(amt) || amt <= 0) {
      setSimError('Please enter a valid transfer amount.');
      return;
    }
    if (simSender.trim().toLowerCase() === simReceiver.trim().toLowerCase()) {
      setSimError('Sender and receiver must be different.');
      return;
    }

    setSimulating(true);
    setSimError(null);
    setSimResult(null);

    try {
      const res = await apiRequest<any>('/api/sync/manual-request', {
        method: 'POST',
        body: JSON.stringify({
          sender: simSender.trim(),
          receiver: simReceiver.trim(),
          amount: amt,
        }),
      });

      const txId = res.transactionId || `tx_${Date.now()}`;
      await saveTransaction({
        transactionId: txId,
        sender: simSender.trim(),
        receiver: simReceiver.trim(),
        amount: amt,
        nonce: `nonce_${txId}`,
        createdAt: new Date().toISOString(),
        status: 'SUCCESS',
        syncAttempts: 1,
        lastSyncAttempt: new Date().toISOString(),
      });

      if (user?.username) {
        const myVpa = (user.vpa || `${user.username}@demo`).toLowerCase();
        if (simReceiver.trim().toLowerCase() === myVpa) {
          await creditWalletBalance(user.username, amt);
        } else if (simSender.trim().toLowerCase() === myVpa) {
          try { await deductWalletBalance(user.username, amt); } catch {}
        }
      }

      setSimResult(
        `Settled ₹${amt.toFixed(2)} (${simSender} → ${simReceiver}). Account balances — ${simSender}: ₹${Number(res.senderAccountBalance).toFixed(2)}, ${simReceiver}: ₹${Number(res.receiverAccountBalance).toFixed(2)}.`
      );
      await loadAllTransactions();
    } catch (err: any) {
      setSimError(err.message || 'Simulation transfer failed');
    } finally {
      setSimulating(false);
    }
  };

  const pendingCount = localTransactions.filter((t) => t.status === 'PENDING_SYNC').length;

  const formatLastSynced = (iso: string | null) => {
    if (!iso) return 'Never';
    try {
      return new Date(iso).toLocaleString([], {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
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
        <span>{status === 'FRAUD_FLAGGED' || status === 'FLAGGED' ? 'Flagged' : 'Failed'}</span>
      </span>
    );
  };

  const filteredLocal = localTransactions.filter((tx) => {
    if (filter === 'pending') return tx.status === 'PENDING_SYNC' || tx.status === 'SYNCING';
    if (filter === 'settled') return tx.status === 'SUCCESS';
    if (filter === 'failed') return tx.status === 'FAILED' || tx.status === 'FRAUD_FLAGGED';
    return true;
  });

  const filteredRemote = remoteTransactions.filter((tx) => {
    if (filter === 'pending') return false;
    if (filter === 'settled') return tx.status === 'SETTLED';
    if (filter === 'failed') return tx.status === 'FLAGGED' || tx.status === 'REJECTED';
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h2 className="page-title">Transactions</h2>
          <p className="text-secondary">Local offsetDB payment queue and synchronized bank settlement ledger</p>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            onClick={loadAllTransactions}
            className="btn btn-secondary btn-sm"
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spinner' : ''} />
            <span>Refresh</span>
          </button>
          {isOnline && (
            <button
              type="button"
              onClick={handleManualSync}
              disabled={syncState.isSyncing}
              className="btn btn-primary btn-sm"
            >
              <UploadCloud size={14} />
              <span>{syncState.isSyncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Sync Summary Strip */}
      <div className="card-compact" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span className={`status-label ${syncState.isSyncing ? 'status-neutral' : pendingCount > 0 ? 'status-warning' : 'status-success'}`}>
            {syncState.isSyncing ? (
              <RefreshCw size={12} className="spinner" />
            ) : pendingCount > 0 ? (
              <Clock size={12} />
            ) : (
              <CheckCircle2 size={12} />
            )}
            <span>
              {syncState.isSyncing
                ? 'Syncing...'
                : pendingCount > 0
                  ? `${pendingCount} transaction(s) waiting to sync`
                  : 'All transactions synchronized'}
            </span>
          </span>
          <span className="text-secondary">Last synced: {formatLastSynced(syncState.lastSyncedAt)}</span>
        </div>

        {manualSyncMsg && (
          <div style={{ fontSize: '12px', color: 'var(--success)', fontWeight: 500 }}>
            {manualSyncMsg}
          </div>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="tab-bar">
        {[
          { key: 'all', label: `All (${localTransactions.length})` },
          { key: 'pending', label: `Pending Sync (${pendingCount})` },
          { key: 'settled', label: 'Settled' },
          { key: 'failed', label: 'Flagged / Failed' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            className={`tab-btn ${filter === item.key ? 'active' : ''}`}
            onClick={() => setFilter(item.key as FilterTab)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Local offsetDB Ledger Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 className="section-title">Local offsetDB Ledger ({filteredLocal.length})</h3>
          <span className="text-secondary">IndexedDB persistence</span>
        </div>

        {filteredLocal.length === 0 ? (
          <div style={{ padding: '28px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '14px', fontWeight: 500 }}>No local transactions match this filter</div>
            <div className="text-secondary" style={{ marginTop: '4px' }}>
              Offline payments and synced entries appear here with immutable nonces.
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Counterparty</th>
                  <th>Direction</th>
                  <th>Nonce / Attempts</th>
                  <th>Status</th>
                  <th className="align-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {filteredLocal.map((tx) => {
                  const received = isReceived(tx.receiver);
                  return (
                    <tr key={tx.transactionId}>
                      <td className="tabular-nums text-secondary" style={{ whiteSpace: 'nowrap' }}>
                        {new Date(tx.createdAt).toLocaleString([], {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>
                          {received ? `From ${tx.sender}` : `To ${tx.receiver}`}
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
                      <td className="text-secondary" style={{ fontFamily: 'monospace', fontSize: '11px' }}>
                        {tx.nonce} ({tx.syncAttempts || 0} tries)
                      </td>
                      <td>{renderStatus(tx.status)}</td>
                      <td
                        className="align-right tabular-nums"
                        style={{ fontWeight: 600, color: received ? 'var(--success)' : 'var(--text-primary)' }}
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

      {/* Server Settled Ledger Table */}
      {filteredRemote.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 className="section-title">Server Settled Ledger ({filteredRemote.length})</h3>
            <span className="text-secondary">Spring Boot authoritative records</span>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Settled At</th>
                  <th>Counterparty</th>
                  <th>Source</th>
                  <th>Status</th>
                  <th className="align-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {filteredRemote.map((tx, idx) => {
                  const received = isReceived(tx.receiverVpa);
                  const amt = tx.amount != null ? Number(tx.amount) : 0;
                  return (
                    <tr key={tx.id || idx}>
                      <td className="tabular-nums text-secondary" style={{ whiteSpace: 'nowrap' }}>
                        {tx.settledAt ? new Date(tx.settledAt).toLocaleTimeString() : 'Settled'}
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>
                          {received ? `From ${tx.senderVpa}` : `To ${tx.receiverVpa}`}
                        </div>
                        <div className="text-secondary">
                          {received ? `Credited to ${tx.receiverVpa}` : `Debited from ${tx.senderVpa}`}
                        </div>
                      </td>
                      <td className="text-secondary">
                        {tx.bridgeNodeId || 'online'} ({tx.hopCount || 0} hops)
                      </td>
                      <td>{renderStatus(tx.status)}</td>
                      <td
                        className="align-right tabular-nums"
                        style={{ fontWeight: 600, color: received ? 'var(--success)' : 'var(--text-primary)' }}
                      >
                        {received ? '+' : '-'}₹{amt.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manual Request & Core Bank Settlement Simulation */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h3 className="section-title">Account Transfer Simulation</h3>
            <div className="text-secondary">
              Execute a two-party settlement request between Alice and Bob to debit sender, credit receiver, and update both activity ledgers.
            </div>
          </div>
          <span className="status-label status-neutral">Demo utility</span>
        </div>

        {simResult && (
          <div className="alert-banner alert-success">
            <span>{simResult}</span>
          </div>
        )}

        {simError && (
          <div className="alert-banner alert-error">
            <span>{simError}</span>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' }}>
          <div className="input-group">
            <label className="input-label" htmlFor="sim-sender">Sender (debited)</label>
            <select
              id="sim-sender"
              className="input-field"
              value={simSender}
              onChange={(e) => {
                setSimSender(e.target.value);
                if (e.target.value === simReceiver) {
                  setSimReceiver(e.target.value === 'bob@demo' ? 'alice@demo' : 'bob@demo');
                }
              }}
            >
              <option value="bob@demo">Bob (bob@demo)</option>
              <option value="alice@demo">Alice (alice@demo)</option>
            </select>
          </div>

          <div className="input-group">
            <label className="input-label" htmlFor="sim-receiver">Receiver (credited)</label>
            <select
              id="sim-receiver"
              className="input-field"
              value={simReceiver}
              onChange={(e) => {
                setSimReceiver(e.target.value);
                if (e.target.value === simSender) {
                  setSimSender(e.target.value === 'alice@demo' ? 'bob@demo' : 'alice@demo');
                }
              }}
            >
              <option value="alice@demo">Alice (alice@demo)</option>
              <option value="bob@demo">Bob (bob@demo)</option>
            </select>
          </div>

          <div className="input-group">
            <label className="input-label" htmlFor="sim-amount">Amount (₹)</label>
            <input
              id="sim-amount"
              type="number"
              className="input-field tabular-nums"
              value={simAmount}
              onChange={(e) => setSimAmount(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '6px' }}>
            {['100', '250', '500'].map((val) => (
              <button
                key={val}
                type="button"
                className="btn btn-secondary btn-sm tabular-nums"
                onClick={() => setSimAmount(val)}
              >
                ₹{val}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSimulateTransfer}
            disabled={simulating || !isOnline}
            className="btn btn-primary btn-sm"
          >
            {simulating
              ? 'Settling transfer...'
              : `Execute ${simSender.split('@')[0]} → ${simReceiver.split('@')[0]}`}
          </button>
        </div>
      </div>
    </div>
  );
};
