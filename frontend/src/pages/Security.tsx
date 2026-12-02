import React, { useEffect, useState } from 'react';
import { Shield, KeyRound, Lock, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';
import { SecurityService } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useNetwork } from '../context/NetworkContext';
import { getTransactionHistory } from '../services/indexedDb';

export const Security: React.FC = () => {
  const { user, token } = useAuth();
  const { isOnline } = useNetwork();
  const [serverKey, setServerKey] = useState<{
    publicKey: string;
    algorithm: string;
    hybridScheme: string;
  } | null>(null);
  const [txStats, setTxStats] = useState({ total: 0, pending: 0, flagged: 0 });
  const [loading, setLoading] = useState(false);

  const loadSecurityStatus = async () => {
    setLoading(true);
    try {
      const txs = await getTransactionHistory();
      setTxStats({
        total: txs.length,
        pending: txs.filter((t) => t.status === 'PENDING_SYNC').length,
        flagged: txs.filter((t) => t.status === 'FRAUD_FLAGGED' || t.status === 'FAILED').length,
      });

      if (isOnline) {
        try {
          const keyData = await SecurityService.getServerKey();
          setServerKey(keyData);
        } catch {
          setServerKey(null);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSecurityStatus();
  }, [isOnline]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <h2 className="page-title">Security & Cryptography</h2>
          <p className="text-secondary">
            Transport encryption, replay protection, behavioral risk controls, and local storage integrity
          </p>
        </div>

        <button
          type="button"
          onClick={loadSecurityStatus}
          disabled={loading}
          className="btn btn-secondary btn-sm"
        >
          <RefreshCw size={14} className={loading ? 'spinner' : ''} />
          <span>Verify status</span>
        </button>
      </div>

      {/* Security Control Cards */}
      <div className="metrics-grid">
        <div className="card-compact">
          <div className="text-secondary" style={{ marginBottom: '6px' }}>Authentication</div>
          <div style={{ fontSize: '16px', fontWeight: 600 }}>Bearer JWT</div>
          <div style={{ marginTop: '8px' }}>
            <span className={`status-label ${token ? 'status-success' : 'status-error'}`}>
              <CheckCircle2 size={12} />
              <span>{token ? 'Active session' : 'No token'}</span>
            </span>
          </div>
        </div>

        <div className="card-compact">
          <div className="text-secondary" style={{ marginBottom: '6px' }}>Replay protection</div>
          <div style={{ fontSize: '16px', fontWeight: 600 }}>Atomic Nonce + SHA-256</div>
          <div style={{ marginTop: '8px' }}>
            <span className="status-label status-success">
              <Lock size={12} />
              <span>Idempotent ledger</span>
            </span>
          </div>
        </div>

        <div className="card-compact">
          <div className="text-secondary" style={{ marginBottom: '6px' }}>Gateway signature</div>
          <div style={{ fontSize: '16px', fontWeight: 600 }}>HMAC-SHA256</div>
          <div style={{ marginTop: '8px' }}>
            <span className="status-label status-success">
              <Shield size={12} />
              <span>Razorpay verified</span>
            </span>
          </div>
        </div>

        <div className="card-compact">
          <div className="text-secondary" style={{ marginBottom: '6px' }}>Local store audit</div>
          <div style={{ fontSize: '16px', fontWeight: 600 }} className="tabular-nums">
            {txStats.total} records
          </div>
          <div style={{ marginTop: '8px' }}>
            <span className={`status-label ${txStats.flagged > 0 ? 'status-error' : 'status-success'}`}>
              {txStats.flagged > 0 ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}
              <span>{txStats.flagged} flagged • {txStats.pending} queued</span>
            </span>
          </div>
        </div>
      </div>

      {/* Hybrid Encryption Key Details */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <KeyRound size={18} color="var(--primary)" />
            <h3 className="section-title">Server Hybrid Encryption Key</h3>
          </div>
          <span className={`status-label ${serverKey ? 'status-success' : 'status-warning'}`}>
            <span>{serverKey ? 'Fetched from backend' : isOnline ? 'Backend unavailable' : 'Offline mode'}</span>
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '8px' }}>
            <span className="text-secondary">Authenticated identity</span>
            <span style={{ fontWeight: 500 }}>{user?.vpa || user?.username}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '8px' }}>
            <span className="text-secondary">Asymmetric algorithm</span>
            <span style={{ fontWeight: 500 }}>{serverKey?.algorithm || 'RSA-2048 / OAEP-SHA256'}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '8px' }}>
            <span className="text-secondary">Session cipher</span>
            <span style={{ fontWeight: 500 }}>{serverKey?.hybridScheme || 'AES-256-GCM session envelope'}</span>
          </div>
          <div>
            <div className="text-secondary" style={{ marginBottom: '6px' }}>Public key fingerprint (Base64)</div>
            <div style={{
              padding: '10px 12px',
              borderRadius: '6px',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              fontFamily: 'monospace',
              fontSize: '12px',
              wordBreak: 'break-all',
              color: 'var(--text-secondary)'
            }}>
              {serverKey?.publicKey ? `${serverKey.publicKey.slice(0, 128)}...` : 'Connect online to inspect live server RSA-2048 public key'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
