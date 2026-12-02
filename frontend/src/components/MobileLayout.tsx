import React, { useState } from 'react';
import { NavLink, Outlet, useLocation, Link } from 'react-router-dom';
import {
  LayoutGrid,
  ArrowUpRight,
  ArrowDownLeft,
  Wallet,
  ArrowLeftRight,
  Shield,
  Settings,
  Menu,
  X,
  Sun,
  Moon
} from 'lucide-react';
import { BottomNav } from './BottomNav';
import { useNetwork } from '../context/NetworkContext';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/scan', label: 'Send Money', icon: ArrowUpRight },
  { to: '/receive', label: 'Receive Money', icon: ArrowDownLeft },
  { to: '/wallet', label: 'Offline Wallet', icon: Wallet },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/security', label: 'Security', icon: Shield },
  { to: '/profile', label: 'Settings', icon: Settings },
];

function resolvePageTitle(pathname: string): string {
  if (pathname === '/') return 'Overview';
  if (pathname.startsWith('/scan') || pathname.startsWith('/send')) return 'Send Money';
  if (pathname.startsWith('/receive')) return 'Receive Money';
  if (pathname.startsWith('/wallet')) return 'Offline Wallet';
  if (pathname.startsWith('/transactions')) return 'Transactions';
  if (pathname.startsWith('/security')) return 'Security';
  if (pathname.startsWith('/profile') || pathname.startsWith('/settings')) return 'Settings';
  return 'OffSet';
}

export const MobileLayout: React.FC = () => {
  const { isOnline, toggleSimulatedOffline, isSimulatedOffline } = useNetwork();
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const pageTitle = resolvePageTitle(location.pathname);
  const userInitial = user?.username ? user.username.charAt(0).toUpperCase() : 'U';

  return (
    <div className="app-shell">
      {/* Mobile Backdrop */}
      <div
        className={`sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      {/* Fixed-Width Left Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Main Navigation">
        <div className="sidebar-brand">
          <Link
            to="/"
            onClick={() => setSidebarOpen(false)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              textDecoration: 'none',
              color: 'var(--text-primary)'
            }}
          >
            <img
              src="/offset-logo.png"
              alt="OffSet logo"
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '6px',
                objectFit: 'cover',
                border: '1px solid var(--border)',
                display: 'block',
                flexShrink: 0
              }}
            />
            <div>
              <div style={{ fontSize: '16px', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1 }}>
                OffSet
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 500 }}>
                Payment Infrastructure
              </div>
            </div>
          </Link>

          <button
            type="button"
            className="sidebar-close-btn"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            onClick={toggleTheme}
            className="btn btn-secondary"
            style={{ width: '100%', justifyContent: 'space-between', height: '36px', padding: '0 12px', fontSize: '13px' }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
              <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
              {theme === 'light' ? 'Off' : 'On'}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="main-area">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <h1 className="page-title" style={{ fontSize: '18px', fontWeight: 600 }}>
              {pageTitle}
            </h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {/* Connectivity Indicator (click to simulate offline/online) */}
            <button
              type="button"
              onClick={toggleSimulatedOffline}
              className={`status-label ${isOnline ? 'status-success' : 'status-warning'}`}
              style={{ cursor: 'pointer', height: '32px', padding: '0 10px' }}
              title={isSimulatedOffline ? 'Simulated offline active. Click to restore online.' : 'Online. Click to simulate offline mode.'}
            >
              <span
                className="status-dot"
                style={{ backgroundColor: isOnline ? 'var(--success)' : 'var(--warning)' }}
              />
              <span>{isOnline ? 'Online' : 'Offline'}</span>
            </button>

            {/* Quick Theme Switch */}
            <button
              type="button"
              onClick={toggleTheme}
              className="btn btn-secondary btn-sm"
              style={{ width: '32px', padding: 0 }}
              title={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>

            {/* User Profile Link */}
            <Link
              to="/profile"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                textDecoration: 'none',
                color: 'var(--text-primary)',
                padding: '3px 8px 3px 3px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg-card)',
                height: '32px'
              }}
              title={user?.vpa || user?.username || 'Account'}
            >
              <span style={{
                width: '24px',
                height: '24px',
                borderRadius: '4px',
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '12px',
                fontWeight: 600,
                color: 'var(--text-primary)'
              }}>
                {userInitial}
              </span>
              <span style={{ fontSize: '12px', fontWeight: 500 }} className="hide-on-xs">
                {user?.vpa || user?.username}
              </span>
            </Link>
          </div>
        </header>

        <main className="page-container">
          <Outlet />
        </main>

        <BottomNav />
      </div>
    </div>
  );
};
