import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { SyncService } from '../services/syncService';

interface NetworkContextType {
  isOnline: boolean;
  toggleSimulatedOffline: () => void;
  isSimulatedOffline: boolean;
  syncNow: () => Promise<any>;
}

const NetworkContext = createContext<NetworkContextType | undefined>(undefined);

export const NetworkProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [actualOnline, setActualOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSimulatedOffline, setIsSimulatedOffline] = useState<boolean>(false);
  const previousOnlineRef = useRef<boolean>(false);

  const isOnline = actualOnline && !isSimulatedOffline;

  const syncNow = async () => {
    return SyncService.syncPendingTransactions();
  };

  useEffect(() => {
    setActualOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const handleOnline = () => setActualOnline(true);
    const handleOffline = () => setActualOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Automatic Synchronization Triggers:
  // 1. When app starts (if online)
  // 2. When network becomes available
  useEffect(() => {
    if (isOnline) {
      console.log('Internet connectivity detected. Triggering automatic sync...');
      SyncService.syncPendingTransactions().catch((err) => {
        console.warn('Auto sync attempt encountered issue:', err);
      });
    }
    previousOnlineRef.current = isOnline;
  }, [isOnline]);

  const toggleSimulatedOffline = () => {
    setIsSimulatedOffline(prev => !prev);
  };

  return (
    <NetworkContext.Provider
      value={{
        isOnline,
        toggleSimulatedOffline,
        isSimulatedOffline,
        syncNow,
      }}
    >
      {children}
    </NetworkContext.Provider>
  );
};

export const useNetwork = (): NetworkContextType => {
  const context = useContext(NetworkContext);
  if (!context) {
    throw new Error('useNetwork must be used within a NetworkProvider');
  }
  return context;
};
