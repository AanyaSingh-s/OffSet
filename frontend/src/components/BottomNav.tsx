import React from 'react';
import { NavLink } from 'react-router-dom';
import { LayoutGrid, ArrowUpRight, Wallet, ArrowLeftRight } from 'lucide-react';

export const BottomNav: React.FC = () => {
  return (
    <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
      <NavLink
        to="/"
        className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
        end
      >
        <LayoutGrid size={18} />
        <span>Overview</span>
      </NavLink>

      <NavLink
        to="/scan"
        className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
      >
        <ArrowUpRight size={18} />
        <span>Send</span>
      </NavLink>

      <NavLink
        to="/wallet"
        className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
      >
        <Wallet size={18} />
        <span>Wallet</span>
      </NavLink>

      <NavLink
        to="/transactions"
        className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
      >
        <ArrowLeftRight size={18} />
        <span>Activity</span>
      </NavLink>
    </nav>
  );
};
