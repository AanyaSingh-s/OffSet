import React from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useNetwork } from '../context/NetworkContext';
import { useNavigate } from 'react-router-dom';
import { LogOut, ShieldCheck, Smartphone, Sun, Moon, Wifi, WifiOff } from 'lucide-react';

export const Profile: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { isOnline, isSimulatedOffline, toggleSimulatedOffline } = useNetwork();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '720px' }}>
      <div>
        <h2 className="page-title">Settings</h2>
        <p className="text-secondary">Account profile, appearance preferences, and device configuration</p>
      </div>

      {/* User Account Card */}
      <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '6px',
            backgroundColor: 'var(--primary)',
            color: 'var(--primary-fg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '18px',
            fontWeight: 700
          }}>
            {user?.username ? user.username.charAt(0).toUpperCase() : 'U'}
          </div>
          <div>
            <div style={{ fontSize: '16px', fontWeight: 600 }}>
              {user?.username ? user.username.charAt(0).toUpperCase() + user.username.slice(1) : 'Authenticated User'}
            </div>
            <div style={{ fontSize: '13px', color: 'var(--primary)', fontWeight: 500, fontFamily: 'monospace' }}>
              {user?.vpa || 'Not configured'}
            </div>
            <div className="text-secondary">Bearer JWT authentication active</div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="btn btn-danger btn-sm"
        >
          <LogOut size={14} />
          <span>Sign out</span>
        </button>
      </div>

      {/* Appearance / Theme Preference */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h3 className="section-title">Appearance</h3>
            <div className="text-secondary">Select solid fintech light or dark theme (persisted in localStorage)</div>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`btn btn-sm ${theme === 'light' ? 'btn-primary' : 'btn-secondary'}`}
            >
              <Sun size={14} />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`btn btn-sm ${theme === 'dark' ? 'btn-primary' : 'btn-secondary'}`}
            >
              <Moon size={14} />
              <span>Dark</span>
            </button>
          </div>
        </div>
      </div>

      {/* Network & Offline Simulation */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h3 className="section-title">Connectivity simulation</h3>
            <div className="text-secondary">
              Toggle simulated offline mode to test local IndexedDB payment capture and deferred sync
            </div>
          </div>

          <button
            type="button"
            onClick={toggleSimulatedOffline}
            className="btn btn-secondary btn-sm"
          >
            {isOnline ? <Wifi size={14} color="var(--success)" /> : <WifiOff size={14} color="var(--warning)" />}
            <span>{isSimulatedOffline ? 'Restore Online Mode' : 'Simulate Offline Mode'}</span>
          </button>
        </div>
      </div>

      {/* Device Configuration */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <h3 className="section-title">Device configuration</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '10px' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)' }}>
              <Smartphone size={15} />
              <span>Client platform</span>
            </span>
            <span style={{ fontWeight: 500 }}>React + Capacitor Android</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '10px' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)' }}>
              <ShieldCheck size={15} color="var(--success)" />
              <span>Local offline database</span>
            </span>
            <span style={{ fontWeight: 500 }}>offsetDB (IndexedDB)</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="text-secondary">Replay protection</span>
            <span style={{ fontWeight: 500, color: 'var(--success)' }}>Atomic Nonce</span>
          </div>
        </div>
      </div>
    </div>
  );
};
