import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NetworkProvider } from './context/NetworkContext';
import { ThemeProvider } from './context/ThemeContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { MobileLayout } from './components/MobileLayout';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
import { Signup } from './pages/Signup';
import { Home } from './pages/Home';
import { Wallet } from './pages/Wallet';
import { Scan } from './pages/Scan';
import { Receive } from './pages/Receive';
import { Transactions } from './pages/Transactions';
import { Security } from './pages/Security';
import { Profile } from './pages/Profile';
import { Loader2 } from 'lucide-react';

const RootEntry: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100vh',
        gap: '12px',
        backgroundColor: 'var(--bg-page)',
        color: 'var(--text-secondary)'
      }}>
        <Loader2 className="spinner" size={28} color="var(--primary)" />
        <span style={{ fontSize: '14px', fontWeight: 500 }}>Loading OffSet...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Landing />;
  }

  return <MobileLayout />;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <NetworkProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Landing & Auth Routes */}
              <Route path="/welcome" element={<Landing />} />
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/register" element={<Signup />} />

              {/* Root shows Landing when logged out, Overview Dashboard when logged in */}
              <Route path="/" element={<RootEntry />}>
                <Route index element={<Home />} />
              </Route>

              {/* Protected Routes wrapped in Fixed Sidebar + Topbar + Mobile Nav */}
              <Route
                element={
                  <ProtectedRoute>
                    <MobileLayout />
                  </ProtectedRoute>
                }
              >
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
