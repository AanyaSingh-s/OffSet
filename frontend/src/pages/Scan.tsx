import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNetwork } from '../context/NetworkContext';
import { QRScanner } from '../components/QRScanner';
import { ParsedQrData } from '../services/qrParser';
import { getWallet, saveWallet, LocalWallet, OffSetTransaction } from '../services/indexedDb';
import { OfflinePaymentService, PaymentExecutionResult } from '../services/offlinePaymentService';
import { WalletService } from '../services/api';
import { CheckCircle2, AlertCircle, Loader2, ArrowLeft, Clock } from 'lucide-react';

type FlowStep = 'recipient' | 'details' | 'review' | 'receipt';

export const Scan: React.FC = () => {
  const { user } = useAuth();
  const { isOnline, toggleSimulatedOffline } = useNetwork();
  const navigate = useNavigate();

  const [step, setStep] = useState<FlowStep>('recipient');
  const [recipient, setRecipient] = useState<ParsedQrData | null>(null);
  const [amount, setAmount] = useState<string>('500.00');
  const [note, setNote] = useState<string>('');
  const [pinDigits, setPinDigits] = useState<string[]>(['1', '2', '3', '4', '', '']);
  const pinInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const [localWallet, setLocalWallet] = useState<LocalWallet | null>(null);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [paymentResult, setPaymentResult] = useState<PaymentExecutionResult | null>(null);

  const loadWallet = async () => {
    if (!user?.username) return;
    try {
      if (isOnline) {
        try {
          const remoteWallet = await WalletService.getWallet();
          const cached: LocalWallet = {
            owner: user.username,
            balance: Number(remoteWallet.balance),
            transactionLimit: Number(remoteWallet.transactionLimit),
            dailyLimit: Number(remoteWallet.dailyLimit),
            dailyUsed: Number(remoteWallet.dailyUsed || 0),
            dailyUsageDate: remoteWallet.dailyUsageDate,
            walletVersion: Number(remoteWallet.walletVersion),
            lastUpdatedAt: new Date().toISOString(),
          };
          await saveWallet(cached);
          setLocalWallet(cached);
          return;
        } catch (e) {
          console.warn('Backend unavailable, loading local wallet from offsetDB:', e);
        }
      }

      const local = await getWallet(user.username);
      setLocalWallet(local || null);
    } catch (err) {
      console.error('Error loading wallet from offsetDB:', err);
    }
  };

  useEffect(() => {
    loadWallet();
  }, [user, isOnline]);

  const handleScanSuccess = (data: ParsedQrData) => {
    setRecipient(data);
    if (data.amount) {
      setAmount(data.amount.toFixed(2));
    }
    if (data.note) {
      setNote(data.note);
    }
    setErrorMsg(null);
    setStep('details');
  };

  const handlePinChange = (index: number, value: string) => {
    const clean = value.replace(/\D/g, '').slice(-1);
    const updated = [...pinDigits];
    updated[index] = clean;
    setPinDigits(updated);
    if (clean && index < 5) {
      pinInputRefs.current[index + 1]?.focus();
    }
  };

  const handlePinKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !pinDigits[index] && index > 0) {
      pinInputRefs.current[index - 1]?.focus();
    }
  };

  const resolvedPin = pinDigits.join('');

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) {
      setErrorMsg('Enter a valid payment amount greater than zero.');
      return;
    }
    if (resolvedPin.length < 4) {
      setErrorMsg('Enter at least a 4-digit UPI PIN.');
      return;
    }
    setStep('review');
  };

  const handleConfirmPayment = async () => {
    if (!recipient || !user?.username) return;
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) {
      setErrorMsg('Please enter a valid amount greater than zero.');
      return;
    }

    setErrorMsg(null);
    setProcessing(true);

    try {
      const result = await OfflinePaymentService.processPayment({
        user: { username: user.username, vpa: user.vpa },
        recipientVpa: recipient.vpa,
        recipientName: recipient.name,
        amount: amt,
        pin: resolvedPin || '1234',
        isOnline,
      });

      if (result.updatedWallet) {
        setLocalWallet(result.updatedWallet);
      }
      setPaymentResult(result);
      setStep('receipt');
    } catch (err: any) {
      setErrorMsg(err.message || 'Payment failed');
    } finally {
      setProcessing(false);
    }
  };

  const stepIndex = step === 'recipient' ? 1 : step === 'details' ? 2 : step === 'review' ? 3 : 4;
  const stepTitle =
    step === 'recipient'
      ? 'Select recipient'
      : step === 'details'
        ? 'Payment details'
        : step === 'review'
          ? 'Review payment'
          : 'Confirmation';

  const tx: OffSetTransaction | undefined = paymentResult?.transaction;
  const availableBal = localWallet?.balance != null ? Number(localWallet.balance) : 0;
  const maxPerTx = localWallet?.transactionLimit != null ? Number(localWallet.transactionLimit) : 2000;

  return (
    <div style={{ maxWidth: '520px', width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Top Sub-Header & Step Progress */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {step !== 'recipient' && step !== 'receipt' && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setStep(step === 'review' ? 'details' : 'recipient');
                }}
                className="btn btn-secondary btn-sm"
                style={{ width: '32px', padding: 0 }}
                aria-label="Go back"
              >
                <ArrowLeft size={15} />
              </button>
            )}
            <h2 className="page-title" style={{ fontSize: '20px' }}>Send Money</h2>
          </div>

          <span className={`status-label ${isOnline ? 'status-success' : 'status-warning'}`}>
            <span className="status-dot" style={{ backgroundColor: isOnline ? 'var(--success)' : 'var(--warning)' }} />
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </span>
        </div>

        {/* 4-Segment Progress Bar */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              style={{
                height: '3px',
                borderRadius: '2px',
                backgroundColor: idx <= stepIndex ? 'var(--primary)' : 'var(--border)'
              }}
            />
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{stepTitle}</span>
          <span className="text-secondary">Step {stepIndex} of 4</span>
        </div>
      </div>

      {/* Step 1: Select Recipient */}
      {step === 'recipient' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="card">
            <QRScanner onScanSuccess={handleScanSuccess} />
          </div>

          <div className="card-compact" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div className="text-secondary">Available offline balance</div>
              <div className="tabular-nums" style={{ fontSize: '18px', fontWeight: 600 }}>
                ₹{availableBal.toFixed(2)}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="text-secondary">Per-payment limit</div>
              <div className="tabular-nums" style={{ fontSize: '14px', fontWeight: 600 }}>
                ₹{maxPerTx.toFixed(2)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Payment Details (Matches Light Theme Reference) */}
      {step === 'details' && recipient && (
        <form onSubmit={handleReviewSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Recipient Summary Card */}
          <div className="card-compact" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '50%',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '14px',
              fontWeight: 600,
              color: 'var(--text-primary)',
              flexShrink: 0
            }}>
              {(recipient.name || recipient.vpa).charAt(0).toUpperCase()}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                {recipient.name || recipient.vpa.split('@')[0]}
              </div>
              <div className="text-secondary">{recipient.vpa}</div>
            </div>
            <button
              type="button"
              onClick={() => { setErrorMsg(null); setStep('recipient'); }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--primary)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Change
            </button>
          </div>

          {errorMsg && (
            <div className="alert-banner alert-error">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Amount Input */}
          <div className="input-group">
            <label className="input-label" htmlFor="pay-amount">Amount</label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <span style={{
                position: 'absolute',
                left: '14px',
                fontSize: '18px',
                fontWeight: 500,
                color: 'var(--text-secondary)'
              }}>
                ₹
              </span>
              <input
                id="pay-amount"
                type="number"
                step="0.01"
                min="1"
                max={maxPerTx}
                className="input-field tabular-nums"
                style={{
                  paddingLeft: '34px',
                  height: '48px',
                  fontSize: '20px',
                  fontWeight: 600
                }}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="500.00"
                disabled={processing}
              />
            </div>
            <div className="text-secondary tabular-nums">
              Available ₹{availableBal.toFixed(2)}. Maximum ₹{maxPerTx.toFixed(2)} per payment.
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="input-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="input-label">Payment method</span>
              <button
                type="button"
                onClick={toggleSimulatedOffline}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--primary)',
                  fontSize: '12px',
                  fontWeight: 500,
                  cursor: 'pointer'
                }}
              >
                {isOnline ? 'Switch to Offline mode' : 'Restore Online mode'}
              </button>
            </div>

            <div style={{
              border: '1px solid var(--border)',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-card)',
              overflow: 'hidden'
            }}>
              {/* Option 1: Offline wallet */}
              <div style={{
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                borderBottom: '1px solid var(--border)',
                backgroundColor: !isOnline ? 'var(--primary-tint)' : 'transparent',
                opacity: !isOnline ? 1 : 0.65
              }}>
                <span style={{
                  width: '16px',
                  height: '16px',
                  borderRadius: '50%',
                  border: !isOnline ? '5px solid var(--primary)' : '1.5px solid var(--border-strong)',
                  marginTop: '2px',
                  flexShrink: 0,
                  backgroundColor: 'var(--bg-card)'
                }} />
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Offline wallet
                  </div>
                  <div className="text-secondary">
                    Recorded on this device, settled at next sync
                  </div>
                </div>
              </div>

              {/* Option 2: Online settlement */}
              <div style={{
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                backgroundColor: isOnline ? 'var(--primary-tint)' : 'transparent',
                opacity: isOnline ? 1 : 0.6
              }}>
                <span style={{
                  width: '16px',
                  height: '16px',
                  borderRadius: '50%',
                  border: isOnline ? '5px solid var(--primary)' : '1.5px solid var(--border-strong)',
                  marginTop: '2px',
                  flexShrink: 0,
                  backgroundColor: 'var(--bg-card)'
                }} />
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Online settlement
                  </div>
                  <div className="text-secondary">
                    {isOnline ? 'Immediate settlement via Spring Boot ledger' : 'Internet connection required'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Note (optional) */}
          <div className="input-group">
            <label className="input-label" htmlFor="pay-note">
              Note <span className="text-secondary">(optional)</span>
            </label>
            <input
              id="pay-note"
              type="text"
              className="input-field"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Lunch split, 30 Nov"
              disabled={processing}
            />
          </div>

          {/* Segmented UPI PIN */}
          <div className="input-group">
            <label className="input-label">UPI PIN</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '8px' }}>
              {pinDigits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => { pinInputRefs.current[idx] = el; }}
                  type="password"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handlePinChange(idx, e.target.value)}
                  onKeyDown={(e) => handlePinKeyDown(idx, e)}
                  aria-label={`PIN digit ${idx + 1}`}
                  className="input-field"
                  style={{
                    textAlign: 'center',
                    fontSize: '18px',
                    fontWeight: 600,
                    padding: 0,
                    height: '44px'
                  }}
                />
              ))}
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%' }}>
            Review payment
          </button>
        </form>
      )}

      {/* Step 3: Review Payment */}
      {step === 'review' && recipient && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <div className="text-secondary">Transfer amount</div>
            <div className="amount-display" style={{ marginTop: '4px' }}>
              ₹{parseFloat(amount).toFixed(2)}
            </div>
          </div>

          {errorMsg && (
            <div className="alert-banner alert-error">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>{errorMsg}</span>
            </div>
          )}

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span className="text-secondary">From</span>
              <span style={{ fontWeight: 500 }}>{user?.vpa || user?.username}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span className="text-secondary">To</span>
              <span style={{ fontWeight: 500 }}>{recipient.name || recipient.vpa} ({recipient.vpa})</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span className="text-secondary">Method</span>
              <span style={{ fontWeight: 500 }}>{isOnline ? 'Online settlement' : 'Offline wallet (offsetDB)'}</span>
            </div>
            {note && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="text-secondary">Note</span>
                <span style={{ fontWeight: 500 }}>{note}</span>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
            <button
              type="button"
              onClick={() => setStep('details')}
              disabled={processing}
              className="btn btn-secondary btn-lg"
              style={{ flex: 1 }}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={handleConfirmPayment}
              disabled={processing}
              className="btn btn-primary btn-lg"
              style={{ flex: 2 }}
            >
              {processing ? (
                <>
                  <Loader2 className="spinner" size={16} />
                  <span>Processing...</span>
                </>
              ) : (
                <span>Confirm & pay ₹{parseFloat(amount).toFixed(2)}</span>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Step 4: Payment Receipt */}
      {step === 'receipt' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
            <div>
              <h3 className="section-title" style={{ fontSize: '18px' }}>
                {paymentResult?.isOffline ? 'Payment Recorded' : 'Online Payment Settled'}
              </h3>
              <div className="amount-display" style={{ marginTop: '6px' }}>
                ₹{parseFloat(amount).toFixed(2)}
              </div>
              <div className="text-secondary" style={{ marginTop: '4px' }}>
                To: <strong style={{ color: 'var(--text-primary)' }}>{recipient?.name || recipient?.vpa}</strong>
              </div>
            </div>

            {paymentResult?.isOffline ? (
              <span className="status-label status-warning">
                <Clock size={13} />
                <span>PENDING SYNC</span>
              </span>
            ) : (
              <span className="status-label status-success">
                <CheckCircle2 size={13} />
                <span>SETTLED</span>
              </span>
            )}
          </div>

          <div className={`alert-banner ${paymentResult?.isOffline ? 'alert-warning' : 'alert-success'}`}>
            <span>
              {paymentResult?.isOffline
                ? 'Offline transaction stored securely on this device in offsetDB. It is not settled yet and will synchronize when connectivity returns.'
                : 'Transaction verified and settled on the Spring Boot core ledger.'}
            </span>
          </div>

          {tx && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="text-secondary">Transaction ID</span>
                <span style={{ fontFamily: 'monospace' }}>{tx.transactionId}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="text-secondary">Nonce</span>
                <span style={{ fontFamily: 'monospace' }}>{tx.nonce}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="text-secondary">Storage</span>
                <span>offsetDB (IndexedDB)</span>
              </div>
              {note && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span className="text-secondary">Note</span>
                  <span>{note}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="text-secondary">Remaining offline balance</span>
                <strong className="tabular-nums">₹{availableBal.toFixed(2)}</strong>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
            <button
              type="button"
              onClick={() => {
                setStep('recipient');
                setRecipient(null);
                setPaymentResult(null);
                setNote('');
              }}
              className="btn btn-secondary"
              style={{ flex: 1 }}
            >
              New payment
            </button>
            <button
              type="button"
              onClick={() => navigate('/transactions')}
              className="btn btn-primary"
              style={{ flex: 1 }}
            >
              View transactions
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
