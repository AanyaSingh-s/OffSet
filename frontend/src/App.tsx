import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { NetworkProvider } from './context/NetworkContext';
import { ThemeProvider } from './context/ThemeContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { MobileLayout } from './components/MobileLayout';
import { Login } from './pages/Login';
import { Home } from './pages/Home';
import { Wallet } from './pages/Wallet';
import { Scan } from './pages/Scan';
import { Receive } from './pages/Receive';
import { Transactions } from './pages/Transactions';
import { Security } from './pages/Security';
import { Profile } from './pages/Profile';

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <NetworkProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Authentication Route */}
              <Route path="/login" element={<Login />} />

              {/* Protected Routes wrapped in Fixed Sidebar + Topbar + Mobile Nav */}
              <Route
                element={
                  <ProtectedRoute>
                    <MobileLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<Home />} />
                <Route path="/wallet" element={<Wallet />} />
                <Route path="/scan" element={<Scan />} />
                <Route path="/send" element={<Scan />} />
                <Route path="/receive" element={<Receive />} />
                <Route path="/transactions" element={<Transactions />} />
                <Route path="/security" element={<Security />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/settings" element={<Profile />} />
              </Route>

              {/* Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </NetworkProvider>
    </ThemeProvider>
  );
};

export default App;
