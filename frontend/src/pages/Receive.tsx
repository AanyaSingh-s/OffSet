import React, { useEffect, useState } from 'react';
import { Copy, Check, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNetwork } from '../context/NetworkContext';
import { getTransactionHistory, OffSetTransaction } from '../services/indexedDb';
import { SyncService } from '../services/syncService';

export const Receive: React.FC = () => {
  const { user } = useAuth();
  const { isOnline } = useNetwork();
  const [requestAmount, setRequestAmount] = useState<string>('');
  const [requestNote, setRequestNote] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [incomingTxs, setIncomingTxs] = useState<OffSetTransaction[]>([]);
  const [loading, setLoading] = useState(false);

  const userVpa = user?.vpa || `${user?.username || 'user'}@demo`;
  const userName = user?.username ? user.username.charAt(0).toUpperCase() + user.username.slice(1) : 'Account Holder';

  const loadIncoming = async () => {
    setLoading(true);
    try {
      if (isOnline && (user?.vpa || user?.username)) {
        await SyncService.pullAndSyncIncoming(user.vpa || user.username).catch(() => {});
      }
      const all = await getTransactionHistory();
      const vpaLower = userVpa.toLowerCase();
      const unameLower = (user?.username || '').toLowerCase();
      const credits = all.filter((tx) => {
        const r = (tx.receiver || '').toLowerCase();
        return r === vpaLower || r === unameLower || (unameLower && r.startsWith(unameLower + '@'));
      });
      setIncomingTxs(credits.slice(0, 10));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIncoming();
  }, [user, isOnline]);

  const buildUpiUri = () => {
    const params = new URLSearchParams({
      pa: userVpa,
      pn: userName,
      cu: 'INR',
    });
    const amt = parseFloat(requestAmount);
    if (!isNaN(amt) && amt > 0) {
      params.set('am', amt.toFixed(2));
    }
    if (requestNote.trim()) {
      params.set('tn', requestNote.trim());
    }
    return `upi://pay?${params.toString()}`;
  };

  const buildJsonPayload = () => {
    const obj: Record<string, any> = {
      vpa: userVpa,
      name: userName,
    };
    const amt = parseFloat(requestAmount);
    if (!isNaN(amt) && amt > 0) {
      obj.amount = Number(amt.toFixed(2));
    }
    if (requestNote.trim()) {
      obj.note = requestNote.trim();
    }
    return JSON.stringify(obj);
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const upiUri = buildUpiUri();
  const jsonPayload = buildJsonPayload();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <h2 className="page-title">Receive Money</h2>
          <p className="text-secondary">Share your VPA or payment URI to receive online or offline payments</p>
        </div>

        <button
          type="button"
          onClick={loadIncoming}
          disabled={loading || !isOnline}
          className="btn btn-secondary btn-sm"
        >
          <RefreshCw size={14} className={loading ? 'spinner' : ''} />
          <span>Pull incoming</span>
        </button>
      </div>

      <div className="two-col-grid">
        {/* Receiving Address & URI Card */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <h3 className="section-title">Your receiving details</h3>

          <div style={{
            padding: '14px',
            borderRadius: '0px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px'
          }}>
            <div>
              <div className="text-secondary">UPI / OffSet VPA</div>
              <div style={{ fontSize: '16px', fontWeight: 600, fontFamily: 'monospace', marginTop: '2px' }}>
                {userVpa}
              </div>
              <div className="text-secondary" style={{ marginTop: '2px' }}>Account holder: {userName}</div>
            </div>

            <button
              type="button"
              onClick={() => handleCopy('vpa', userVpa)}
              className="btn btn-secondary btn-sm"
            >
              {copiedKey === 'vpa' ? <Check size={14} color="var(--success)" /> : <Copy size={14} />}
              <span>{copiedKey === 'vpa' ? 'Copied' : 'Copy VPA'}</span>
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div className="input-group">
              <label className="input-label" htmlFor="req-amount">Request amount (optional)</label>
              <input
                id="req-amount"
                type="number"
                min="1"
                step="0.01"
                className="input-field tabular-nums"
                placeholder="e.g. 500"
                value={requestAmount}
                onChange={(e) => setRequestAmount(e.target.value)}
              />
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="req-note">Note (optional)</label>
              <input
                id="req-note"
                type="text"
                className="input-field"
                placeholder="e.g. Invoice #104"
                value={requestNote}
                onChange={(e) => setRequestNote(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Shareable Payloads Card */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <h3 className="section-title">Shareable payment payloads</h3>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <span className="input-label">Standard UPI URI</span>
              <button
                type="button"
                onClick={() => handleCopy('uri', upiUri)}
                className="btn btn-secondary btn-sm"
              >
                {copiedKey === 'uri' ? <Check size={13} color="var(--success)" /> : <Copy size={13} />}
                <span>{copiedKey === 'uri' ? 'Copied' : 'Copy URI'}</span>
              </button>
            </div>
            <div style={{
              padding: '10px 12px',
              borderRadius: '0px',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              fontFamily: 'monospace',
              fontSize: '12px',
              wordBreak: 'break-all'
            }}>
              {upiUri}
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
              <span className="input-label">JSON QR Payload</span>
              <button
                type="button"
                onClick={() => handleCopy('json', jsonPayload)}
                className="btn btn-secondary btn-sm"
              >
                {copiedKey === 'json' ? <Check size={13} color="var(--success)" /> : <Copy size={13} />}
                <span>{copiedKey === 'json' ? 'Copied' : 'Copy JSON'}</span>
              </button>
            </div>
            <div style={{
              padding: '10px 12px',
              borderRadius: '0px',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              fontFamily: 'monospace',
              fontSize: '12px',
              wordBreak: 'break-all'
            }}>
              {jsonPayload}
            </div>
          </div>
        </div>
      </div>

      {/* Incoming Credits Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 className="section-title">Recent incoming credits ({incomingTxs.length})</h3>
          <span className="text-secondary">Synchronized from backend ledger</span>
        </div>

        {incomingTxs.length === 0 ? (
          <div style={{ padding: '28px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '14px', fontWeight: 500 }}>No incoming payments recorded yet</div>
            <div className="text-secondary" style={{ marginTop: '4px' }}>
              Credits received from other accounts appear here once synchronized.
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date & Time</th>
                  <th>Sender</th>
                  <th>Status</th>
                  <th className="align-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {incomingTxs.map((tx) => (
                  <tr key={tx.transactionId}>
                    <td className="tabular-nums text-secondary">
                      {new Date(tx.createdAt).toLocaleString([], {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td style={{ fontWeight: 500 }}>{tx.sender}</td>
                    <td>
                      <span className="status-label status-success">Credited</span>
                    </td>
                    <td className="align-right tabular-nums" style={{ fontWeight: 600, color: 'var(--success)' }}>
                      +₹{Number(tx.amount).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
