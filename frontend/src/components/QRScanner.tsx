import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Image, Keyboard, AlertCircle, RefreshCw } from 'lucide-react';
import { parseQrPayload, ParsedQrData } from '../services/qrParser';

interface QRScannerProps {
  onScanSuccess: (data: ParsedQrData) => void;
}

export const QRScanner: React.FC<QRScannerProps> = ({ onScanSuccess }) => {
  const [activeTab, setActiveTab] = useState<'camera' | 'manual' | 'upload'>('camera');
  const [manualVpa, setManualVpa] = useState('');
  const [manualName, setManualName] = useState('');
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const startScanner = async () => {
    setScannerError(null);
    try {
      if (!html5QrCodeRef.current) {
        html5QrCodeRef.current = new Html5Qrcode('qr-reader-container');
      }

      await html5QrCodeRef.current.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 220, height: 220 },
        },
        (decodedText) => {
          const parsed = parseQrPayload(decodedText);
          if (parsed) {
            stopScanner();
            onScanSuccess(parsed);
          } else {
            setScannerError(`Unsupported QR code: ${decodedText}`);
          }
        },
        () => {
          // ignore scan frame errors
        }
      );
      setIsScanning(true);
    } catch (err: any) {
      console.warn('Camera initiation failed:', err);
      setScannerError('Camera unavailable or permission denied. Use Manual Entry or Image Upload.');
      setIsScanning(false);
    }
  };

  const stopScanner = async () => {
    if (html5QrCodeRef.current && isScanning) {
      try {
        await html5QrCodeRef.current.stop();
        html5QrCodeRef.current.clear();
      } catch (e) {
        console.warn('Error stopping scanner:', e);
      }
      setIsScanning(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'camera') {
      startScanner();
    } else {
      stopScanner();
    }

    return () => {
      stopScanner();
    };
  }, [activeTab]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const qrScanner = new Html5Qrcode('qr-reader-temp');
      const decoded = await qrScanner.scanFile(file, true);
      const parsed = parseQrPayload(decoded);
      if (parsed) {
        onScanSuccess(parsed);
      } else {
        setScannerError(`Recognized text but not a valid UPI QR: ${decoded}`);
      }
      qrScanner.clear();
    } catch (err: any) {
      setScannerError('Could not decode QR code from the uploaded image.');
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualVpa.trim()) {
      setScannerError('Please enter a recipient VPA (e.g. bob@demo)');
      return;
    }
    const parsed = parseQrPayload(manualVpa.trim());
    if (parsed) {
      onScanSuccess({
        ...parsed,
        name: manualName.trim() || parsed.name,
      });
    } else {
      setScannerError('Invalid UPI VPA format. Must contain "@" (e.g. bob@demo)');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
      {/* Clean Underline Tabs */}
      <div className="tab-bar">
        <button
          type="button"
          onClick={() => setActiveTab('camera')}
          className={`tab-btn ${activeTab === 'camera' ? 'active' : ''}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Camera size={15} />
          <span>Camera Scan</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('manual')}
          className={`tab-btn ${activeTab === 'manual' ? 'active' : ''}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Keyboard size={15} />
          <span>Enter VPA</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('upload');
            fileInputRef.current?.click();
          }}
          className={`tab-btn ${activeTab === 'upload' ? 'active' : ''}`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Image size={15} />
          <span>Upload QR</span>
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileUpload}
      />
      <div id="qr-reader-temp" style={{ display: 'none' }}></div>

      {scannerError && (
        <div className="alert-banner alert-error">
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
          <span>{scannerError}</span>
        </div>
      )}

      {/* Tab: Camera */}
      {activeTab === 'camera' && (
        <div style={{
          position: 'relative',
          width: '100%',
          borderRadius: '0px',
          overflow: 'hidden',
          backgroundColor: '#111418',
          border: '1px solid var(--border)',
          minHeight: '260px'
        }}>
          <div id="qr-reader-container" style={{ width: '100%' }}></div>
          {!isScanning && (
            <div style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '12px',
              padding: '20px',
              textAlign: 'center',
              backgroundColor: 'var(--bg-surface)'
            }}>
              <Camera size={32} color="var(--text-secondary)" />
              <div style={{ fontSize: '13px', color: 'var(--text-primary)', fontWeight: 500 }}>
                Point camera at a UPI or OffSet QR code
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  type="button"
                  onClick={startScanner}
                  className="btn btn-secondary btn-sm"
                >
                  <RefreshCw size={14} />
                  <span>Retry Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('manual')}
                  className="btn btn-primary btn-sm"
                >
                  <Keyboard size={14} />
                  <span>Enter VPA Manually</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Manual VPA */}
      {activeTab === 'manual' && (
        <form onSubmit={handleManualSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="input-group">
            <label className="input-label" htmlFor="manual-vpa">Recipient VPA / UPI ID</label>
            <input
              id="manual-vpa"
              type="text"
              className="input-field"
              placeholder="e.g. bob@demo or carol@demo"
              value={manualVpa}
              onChange={(e) => setManualVpa(e.target.value)}
            />
          </div>

          <div className="input-group">
            <label className="input-label" htmlFor="manual-name">Recipient Name (Optional)</label>
            <input
              id="manual-name"
              type="text"
              className="input-field"
              placeholder="e.g. Bob"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
            />
          </div>

          {/* Quick Demo Payees */}
          <div>
            <div className="text-secondary" style={{ marginBottom: '6px' }}>Quick recipients:</div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {[
                { vpa: 'bob@demo', name: 'Bob' },
                { vpa: 'alice@demo', name: 'Alice' },
                { vpa: 'carol@demo', name: 'Carol' },
              ].map((payee) => (
                <button
                  key={payee.vpa}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => { setManualVpa(payee.vpa); setManualName(payee.name); }}
                >
                  {payee.vpa}
                </button>
              ))}
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%' }}>
            Continue to payment details
          </button>
        </form>
      )}

      {/* Tab: Upload Gallery */}
      {activeTab === 'upload' && (
        <div style={{
          border: '1px dashed var(--border-strong)',
          borderRadius: '0px',
          padding: '24px',
          textAlign: 'center',
          backgroundColor: 'var(--bg-surface)'
        }}>
          <Image size={28} color="var(--text-secondary)" style={{ margin: '0 auto 10px' }} />
          <div style={{ fontSize: '14px', fontWeight: 600 }}>Upload QR code image</div>
          <div className="text-secondary" style={{ margin: '4px 0 16px' }}>
            Supports PNG/JPG screenshots of standard UPI QR codes
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            Select file
          </button>
        </div>
      )}
    </div>
  );
};
