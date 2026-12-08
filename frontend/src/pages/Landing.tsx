import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Database,
  Lock,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  Shield,
  Sun,
  Moon,
  Wifi,
  WifiOff
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

interface LifecycleStage {
  step: string;
  title: string;
  connectivity: 'OFFLINE' | 'ONLINE';
  statusLabel: string;
  statusKind: 'warning' | 'success';
  sender: string;
  receiver: string;
  amount: string;
  walletBalance: string;
  detailKey: string;
  detailVal: string;
  summary: string;
}

const LIFECYCLE_STAGES: LifecycleStage[] = [
  {
    step: '01',
    title: 'Offline QR Payment Captured',
    connectivity: 'OFFLINE',
    statusLabel: 'PENDING SYNC',
    statusKind: 'warning',
    sender: 'alice@demo',
    receiver: 'bob@demo',
    amount: '₹500.00',
    walletBalance: '₹1,500.00',
    detailKey: 'Validation',
    detailVal: '6 / 6 local rules passed',
    summary: 'Zero network detected. Amount validated against offline limits and deducted locally.'
  },
  {
    step: '02',
    title: 'Persisted in offsetDB Vault',
    connectivity: 'OFFLINE',
    statusLabel: 'QUEUED LOCALLY',
    statusKind: 'warning',
    sender: 'alice@demo',
    receiver: 'bob@demo',
    amount: '₹500.00',
    walletBalance: '₹1,500.00',
    detailKey: 'Atomic Nonce',
    detailVal: 'nonce_9c4a7e12b',
    summary: 'Stored in IndexedDB transactions store with immutable transactionId and nonce.'
  },
  {
    step: '03',
    title: 'Connectivity Restored & Risk Scored',
    connectivity: 'ONLINE',
    statusLabel: 'SYNCING',
    statusKind: 'warning',
    sender: 'alice@demo',
    receiver: 'bob@demo',
    amount: '₹500.00',
    walletBalance: '₹1,500.00',
    detailKey: 'ML Risk Score',
    detailVal: '0.04 (LOW • ALLOW)',
    summary: 'SyncService uploads chronologically to Spring Boot with idempotency and ML checks.'
  },
  {
    step: '04',
    title: 'Settled Across Both Accounts',
    connectivity: 'ONLINE',
    statusLabel: 'SETTLED',
    statusKind: 'success',
    sender: 'alice@demo (-₹500)',
    receiver: 'bob@demo (+₹500)',
    amount: '₹500.00',
    walletBalance: '₹1,500.00',
    detailKey: 'Ledger State',
    detailVal: 'Bidirectional pull complete',
    summary: 'Sender debited, receiver credited, and transaction history preserved in both ledgers.'
  }
];

export const Landing: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const { isAuthenticated } = useAuth();
  const [activeStageIdx, setActiveStageIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);

  useEffect(() => {
    if (!autoPlay) return;
    const timer = setInterval(() => {
      setActiveStageIdx((prev) => (prev + 1) % LIFECYCLE_STAGES.length);
    }, 3200);
    return () => clearInterval(timer);
  }, [autoPlay]);

  const stage = LIFECYCLE_STAGES[activeStageIdx];
  const progressPct = ((activeStageIdx + 1) / LIFECYCLE_STAGES.length) * 100;

  return (
    <div style={{ minHeight: '100vh', backgroundColor: 'var(--bg-page)', color: 'var(--text-primary)' }}>
      {/* Top Navigation */}
      <header className="landing-nav">
        <div
          className="landing-inner"
          style={{ height: '64px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}
        >
          <Link
            to="/welcome"
            style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none', color: 'var(--text-primary)' }}
          >
            <img
              src="/offset-logo.png"
              alt="OffSet logo"
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '0px',
                objectFit: 'cover',
                border: '1px solid var(--border)',
                display: 'block'
              }}
            />
            <span style={{ fontSize: '17px', fontWeight: 700, letterSpacing: '-0.02em' }}>OffSet</span>
          </Link>

          <nav className="landing-nav-links" style={{ display: 'flex', alignItems: 'center', gap: '24px', fontSize: '14px', fontWeight: 500 }}>
            <a href="#architecture" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>Architecture</a>
            <a href="#workflow" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>How it works</a>
            <a href="#security" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>Security</a>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={toggleTheme}
              className="btn btn-secondary btn-sm"
              style={{ width: '34px', padding: 0 }}
              aria-label="Toggle theme"
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>

            {isAuthenticated ? (
              <Link to="/" className="btn btn-primary btn-sm">
                <span>Open Dashboard</span>
                <ArrowRight size={14} />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-secondary btn-sm">
                  Sign in
                </Link>
                <Link to="/signup" className="btn btn-primary btn-sm">
                  Sign up
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section style={{ padding: '56px 0 48px', borderBottom: '1px solid var(--border)' }}>
        <div className="landing-inner">
          <div className="landing-hero-grid">
            {/* Hero Copy */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div className="reveal-up">
                <span className="status-label status-success">
                  <Shield size={12} />
                  <span>Offline-First UPI Payment Infrastructure</span>
                </span>
              </div>

              <h1
                className="reveal-up reveal-delay-1"
                style={{
                  fontSize: '36px',
                  fontWeight: 600,
                  lineHeight: 1.16,
                  letterSpacing: '-0.025em',
                  color: 'var(--text-primary)'
                }}
              >
                Reliable UPI payments that settle even after connectivity drops.
              </h1>

              <p
                className="reveal-up reveal-delay-2"
                style={{
                  fontSize: '15px',
                  lineHeight: 1.6,
                  color: 'var(--text-secondary)',
                  maxWidth: '520px'
                }}
              >
                OffSet decouples local transaction capture from centralized settlement. Fund an offline wallet via Razorpay, scan UPI QR codes with zero connectivity, persist signed records in IndexedDB, and reconcile automatically with ML risk scoring once online.
              </p>

              <div className="reveal-up reveal-delay-3" style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', paddingTop: '4px' }}>
                <Link to="/signup" className="btn btn-primary btn-lg">
                  <span>Create account</span>
                  <ArrowRight size={16} />
                </Link>
                <Link to="/login" className="btn btn-secondary btn-lg">
                  <span>Sign in to console</span>
                </Link>
              </div>

              <div
                className="reveal-up reveal-delay-4"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '18px',
                  paddingTop: '8px',
                  borderTop: '1px solid var(--border)',
                  fontSize: '12px',
                  color: 'var(--text-secondary)'
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Database size={14} color="var(--primary)" />
                  <span>IndexedDB (offsetDB)</span>
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <CreditCard size={14} color="var(--primary)" />
                  <span>Razorpay Checkout</span>
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Lock size={14} color="var(--primary)" />
                  <span>RSA-2048 + AES-GCM</span>
                </span>
              </div>
            </div>

            {/* Interactive Animated Lifecycle Simulation Card */}
            <div className="card reveal-up reveal-delay-2" style={{ padding: 0, overflow: 'hidden' }}>
              {/* Card Header */}
              <div style={{
                padding: '14px 18px',
                borderBottom: '1px solid var(--border)',
                backgroundColor: 'var(--bg-surface)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600 }}>Live Settlement Lifecycle</span>
                  <span className="text-secondary tabular-nums">Step {stage.step} / 04</span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className={`status-label ${stage.connectivity === 'ONLINE' ? 'status-success' : 'status-warning'}`}>
                    {stage.connectivity === 'ONLINE' ? <Wifi size={12} /> : <WifiOff size={12} />}
                    <span>{stage.connectivity}</span>
                  </span>

                  <button
                    type="button"
                    onClick={() => setAutoPlay((p) => !p)}
                    className="btn btn-secondary btn-sm"
                    style={{ width: '28px', height: '28px', padding: 0 }}
                    title={autoPlay ? 'Pause lifecycle preview' : 'Play lifecycle preview'}
                    aria-label={autoPlay ? 'Pause animation' : 'Play animation'}
                  >
                    {autoPlay ? <Pause size={12} /> : <Play size={12} />}
                  </button>
                </div>
              </div>

              {/* Animated Progress Strip */}
              <div style={{ width: '100%', height: '3px', backgroundColor: 'var(--bg-surface)' }}>
                <div
                  style={{
                    width: `${progressPct}%`,
                    height: '100%',
                    backgroundColor: 'var(--primary)',
                    transition: 'width 0.35s ease'
                  }}
                />
              </div>

              {/* Animated Stage Body */}
              <div key={stage.step} className="stage-enter" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                  <div>
                    <div className="text-secondary">Stage {stage.step}</div>
                    <div style={{ fontSize: '16px', fontWeight: 600, marginTop: '2px' }}>{stage.title}</div>
                  </div>
                  <span className={`status-label ${stage.statusKind === 'success' ? 'status-success' : 'status-warning'}`}>
                    {stage.statusKind === 'success' ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                    <span>{stage.statusLabel}</span>
                  </span>
                </div>

                {/* Tabular Transaction Snapshot */}
                <div style={{
                  border: '1px solid var(--border)',
                  borderRadius: '0px',
                  backgroundColor: 'var(--bg-page)',
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  fontSize: '13px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="text-secondary">Amount</span>
                    <strong className="tabular-nums" style={{ fontSize: '15px' }}>{stage.amount}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="text-secondary">Sender</span>
                    <span style={{ fontFamily: 'monospace', fontSize: '12px' }}>{stage.sender}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="text-secondary">Receiver</span>
                    <span style={{ fontFamily: 'monospace', fontSize: '12px' }}>{stage.receiver}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="text-secondary">{stage.detailKey}</span>
                    <span style={{ fontWeight: 500, fontFamily: 'monospace', fontSize: '12px' }}>{stage.detailVal}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '6px', borderTop: '1px solid var(--border)' }}>
                    <span className="text-secondary">Offline wallet balance</span>
                    <span className="tabular-nums" style={{ fontWeight: 600 }}>{stage.walletBalance}</span>
                  </div>
                </div>

                <p className="text-secondary" style={{ fontSize: '13px', lineHeight: 1.5 }}>
                  {stage.summary}
                </p>

                {/* Manual Step Switcher */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
                  {LIFECYCLE_STAGES.map((item, idx) => (
                    <button
                      key={item.step}
                      type="button"
                      onClick={() => {
                        setAutoPlay(false);
                        setActiveStageIdx(idx);
                      }}
                      className={`btn btn-sm ${idx === activeStageIdx ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ height: '30px', fontSize: '12px' }}
                    >
                      Step {item.step}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Infrastructure Section */}
      <section id="architecture" style={{ padding: '48px 0', borderBottom: '1px solid var(--border)' }}>
        <div className="landing-inner" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div>
            <h2 className="page-title" style={{ fontSize: '22px' }}>Core payment infrastructure</h2>
            <p className="text-secondary" style={{ fontSize: '14px', marginTop: '4px' }}>
              Built for deterministic balance enforcement, replay resistance, and clean bank reconciliation.
            </p>
          </div>

          <div className="landing-features-grid">
            <div className="card-compact landing-card-interactive reveal-up reveal-delay-1" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <QrCode size={18} color="var(--primary)" />
              <div className="section-title">Offline QR Capture</div>
              <p className="text-secondary" style={{ fontSize: '13px', lineHeight: 1.5 }}>
                Scan standard UPI URIs or enter VPAs offline. Validates session, limits, and offline balance locally before queuing.
              </p>
            </div>

            <div className="card-compact landing-card-interactive reveal-up reveal-delay-2" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <RefreshCw size={18} color="var(--primary)" />
              <div className="section-title">Idempotent Sync</div>
              <p className="text-secondary" style={{ fontSize: '13px', lineHeight: 1.5 }}>
                Chronological batch synchronization prevents duplicate debits via SHA-256 packet hashes and atomic nonces.
              </p>
            </div>

            <div className="card-compact landing-card-interactive reveal-up reveal-delay-3" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <CreditCard size={18} color="var(--primary)" />
              <div className="section-title">Razorpay Funding</div>
              <p className="text-secondary" style={{ fontSize: '13px', lineHeight: 1.5 }}>
                Top up your offline wallet for any selected INR amount using Razorpay Orders and server-side HMAC-SHA256 verification.
              </p>
            </div>

            <div className="card-compact landing-card-interactive reveal-up reveal-delay-4" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <Shield size={18} color="var(--primary)" />
              <div className="section-title">ML Risk Scoring</div>
              <p className="text-secondary" style={{ fontSize: '13px', lineHeight: 1.5 }}>
                Python Scikit-learn behavioral risk evaluation flags anomalous spend patterns alongside hard deterministic checks.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Step Workflow Section */}
      <section id="workflow" style={{ padding: '48px 0', borderBottom: '1px solid var(--border)' }}>
        <div className="landing-inner" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div>
            <h2 className="page-title" style={{ fontSize: '22px' }}>How OffSet works</h2>
            <p className="text-secondary" style={{ fontSize: '14px', marginTop: '4px' }}>
              From pre-funding via Razorpay to offline execution and two-party settlement.
            </p>
          </div>

          <div className="landing-steps-grid">
            <div className="card landing-card-interactive" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span className="text-secondary tabular-nums" style={{ fontWeight: 600, color: 'var(--primary)' }}>STEP 01</span>
              <div className="section-title">Fund offline wallet</div>
              <p className="text-secondary" style={{ fontSize: '13px', lineHeight: 1.5 }}>
                Authenticate with JWT and transfer funds from your linked bank via Razorpay Checkout into your bounded offline wallet.
              </p>
            </div>

            <div className="card landing-card-interactive" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span className="text-secondary tabular-nums" style={{ fontWeight: 600, color: 'var(--primary)' }}>STEP 02</span>
              <div className="section-title">Transact without signal</div>
              <p className="text-secondary" style={{ fontSize: '13px', lineHeight: 1.5 }}>
                When offline, payments are checked against per-transaction and daily caps, debited locally, and saved in offsetDB as PENDING_SYNC.
              </p>
            </div>

            <div className="card landing-card-interactive" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span className="text-secondary tabular-nums" style={{ fontWeight: 600, color: 'var(--primary)' }}>STEP 03</span>
              <div className="section-title">Reconcile automatically</div>
              <p className="text-secondary" style={{ fontSize: '13px', lineHeight: 1.5 }}>
                On reconnect, SyncService settles pending records with Spring Boot and pulls incoming credits for both sender and receiver activity.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Security & Account CTA Section */}
      <section id="security" style={{ padding: '48px 0' }}>
        <div className="landing-inner">
          <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '20px' }}>
            <div style={{ maxWidth: '560px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <h2 className="page-title" style={{ fontSize: '20px' }}>Start testing OffSet in your browser or Android app</h2>
              <p className="text-secondary" style={{ fontSize: '13px', lineHeight: 1.5 }}>
                Create a new account or sign in with the seeded Alice and Bob profiles to test offline QR payments, Razorpay funding, and live synchronization.
              </p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <Link to="/login" className="btn btn-secondary">
                Sign in
              </Link>
              <Link to="/signup" className="btn btn-primary">
                <span>Sign up</span>
                <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer style={{ borderTop: '1px solid var(--border)', padding: '20px 0', backgroundColor: 'var(--bg-sidebar)' }}>
        <div className="landing-inner" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', fontSize: '12px', color: 'var(--text-secondary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <img
              src="/offset-logo.png"
              alt="OffSet logo"
              style={{ width: '20px', height: '20px', borderRadius: '0px', objectFit: 'cover' }}
            />
            <span>OffSet Payment Infrastructure</span>
          </div>
          <div style={{ display: 'flex', gap: '16px' }}>
            <Link to="/login" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>Sign in</Link>
            <Link to="/signup" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>Sign up</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
