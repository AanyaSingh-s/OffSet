import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { AlertCircle, Loader2, ArrowRight, ArrowLeft, Shield, Sun, Moon } from 'lucide-react';

export const Signup: React.FC = () => {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [vpa, setVpa] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { register } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim();

    if (cleanUser.length < 3 || cleanUser.length > 50) {
      setErrorMsg('Username must be between 3 and 50 characters.');
      return;
    }
    if (password.length < 4) {
      setErrorMsg('Password must be at least 4 characters.');
      return;
    }
    if (vpa.trim() && !vpa.includes('@')) {
      setErrorMsg('VPA must contain "@" (e.g. name@offset) or leave blank for default.');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      await register({
        username: cleanUser,
        password,
        fullName: fullName.trim() || undefined,
        vpa: vpa.trim() || undefined,
      });
      navigate('/', { replace: true });
    } catch (err: any) {
      setErrorMsg(err.message || 'Registration failed. Check backend connectivity or try another username.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const previewVpa = vpa.trim() || (username.trim() ? `${username.trim()}@offset` : 'username@offset');

  return (
    <div style={{
      minHeight: '100vh',
      backgroundColor: 'var(--bg-page)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      position: 'relative'
    }}>
      <div style={{
        position: 'absolute',
        top: '20px',
        left: '20px',
        right: '20px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center'
      }}>
        <Link to="/welcome" className="btn btn-secondary btn-sm">
          <ArrowLeft size={14} />
          <span>Home</span>
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          className="btn btn-secondary btn-sm"
          aria-label="Toggle theme"
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
        </button>
      </div>

      <div className="reveal-up" style={{ width: '100%', maxWidth: '420px', display: 'flex', flexDirection: 'column', gap: '20px', marginTop: '36px' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img
            src="/offset-logo.png"
            alt="OffSet logo"
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '0px',
              objectFit: 'cover',
              border: '1px solid var(--border)',
              display: 'block',
              flexShrink: 0
            }}
          />
          <div>
            <h1 className="page-title" style={{ fontSize: '24px' }}>OffSet</h1>
            <p className="text-secondary">Create an offline-ready payment account</p>
          </div>
        </div>

        {/* Error Banner */}
        {errorMsg && (
          <div className="alert-banner alert-error">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Signup Card */}
        <div className="card">
          <h2 className="section-title" style={{ marginBottom: '16px' }}>Create account</h2>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="input-group">
              <label className="input-label" htmlFor="signup-fullname">
                Full name <span className="text-secondary">(optional)</span>
              </label>
              <input
                id="signup-fullname"
                type="text"
                className="input-field"
                placeholder="e.g. Aanya Singh"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={isSubmitting}
              />
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="signup-username">Username</label>
              <input
                id="signup-username"
                type="text"
                className="input-field"
                placeholder="e.g. aanya (min 3 characters)"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoCapitalize="none"
                autoComplete="username"
                disabled={isSubmitting}
              />
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="signup-vpa">
                UPI / OffSet VPA <span className="text-secondary">(optional)</span>
              </label>
              <input
                id="signup-vpa"
                type="text"
                className="input-field"
                placeholder="e.g. aanya@offset"
                value={vpa}
                onChange={(e) => setVpa(e.target.value)}
                autoCapitalize="none"
                disabled={isSubmitting}
              />
              <span className="text-secondary">
                Assigned address: <code style={{ color: 'var(--text-primary)' }}>{previewVpa}</code>
              </span>
            </div>

            <div className="input-group">
              <label className="input-label" htmlFor="signup-password">Password</label>
              <input
                id="signup-password"
                type="password"
                className="input-field"
                placeholder="Minimum 4 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                disabled={isSubmitting}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              style={{ width: '100%', marginTop: '4px' }}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="spinner" size={18} />
                  <span>Creating account...</span>
                </>
              ) : (
                <>
                  <span>Create account</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>

          <div style={{
            marginTop: '18px',
            paddingTop: '16px',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '13px'
          }}>
            <span className="text-secondary">Already have an account?</span>
            <Link to="/login" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'none' }}>
              Sign in
            </Link>
          </div>
        </div>

        <div className="text-secondary" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
          <Shield size={14} />
          <span>Initializes linked ledger account & offline wallet</span>
        </div>
      </div>
    </div>
  );
};
