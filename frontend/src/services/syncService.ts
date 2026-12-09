/**
 * Day 7: OffSet Automatic Synchronization Service
 * Manages background and on-demand synchronization between offsetDB and Spring Boot backend.
 *
 * Enforces:
 *   1. Chronological sorting by creation time
 *   2. Status transition: PENDING_SYNC -> SYNCING -> SUCCESS / DUPLICATE / FAILED / FRAUD_FLAGGED
 *   3. Resilience: If backend is unavailable, transaction returns to PENDING_SYNC with incremented syncAttempts
 *   4. Retention: Transactions are NOT deleted upon success, preserving full history
 *   5. Idempotent at-most-once execution
 */

import {
  getPendingTransactions,
  getTransactionHistory,
  updateTransaction,
  getTransaction,
  saveTransaction,
  creditWalletBalance,
  OffSetTransaction,
} from './indexedDb';
import { getStoredToken, getStoredUser, resolveApiUrl } from './api';

export interface SyncState {
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  message?: string;
}

export type SyncListener = (state: SyncState) => void;

const LAST_SYNCED_KEY = 'offset_last_synced_at';

function authenticatedHeaders(): Record<string, string> {
  const token = getStoredToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

class SyncServiceManager {
  private isSyncing = false;
  private listeners: Set<SyncListener> = new Set();
  private memoryLastSyncedAt: string | null = null;

  public subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    // Initial emit
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  public getLastSyncedAt(): string | null {
    try {
      if (typeof localStorage !== 'undefined') {
        return localStorage.getItem(LAST_SYNCED_KEY) || this.memoryLastSyncedAt;
      }
    } catch {
      // ignore
    }
    return this.memoryLastSyncedAt;
  }

  public setLastSyncedAt(timestamp: string): void {
    this.memoryLastSyncedAt = timestamp;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LAST_SYNCED_KEY, timestamp);
      }
    } catch {
      // ignore
    }
  }

  public getState(pendingCount = 0, message?: string): SyncState {
    return {
      isSyncing: this.isSyncing,
      pendingCount,
      lastSyncedAt: this.getLastSyncedAt(),
      message,
    };
  }

  private notify(pendingCount = 0, message?: string) {
    const state = this.getState(pendingCount, message);
    this.listeners.forEach((listener) => {
      try {
        listener(state);
      } catch (err) {
        console.error('Error in sync listener:', err);
      }
    });
  }

  /**
   * Main synchronization loop.
   * Can be passed custom backend fetcher for testing environments.
   */
  public async syncPendingTransactions(
    syncEndpoint = '/api/sync/transaction',
    customFetch?: typeof fetch,
    options?: { enablePull?: boolean; userVpaOrName?: string }
  ): Promise<{ synced: number; duplicates: number; failed: number; fraud: number; pulled?: number }> {
    if (this.isSyncing) {
      console.log('Sync already in progress. Skipping duplicate invocation.');
      return { synced: 0, duplicates: 0, failed: 0, fraud: 0, pulled: 0 };
    }

    this.isSyncing = true;
    let pendingTxList: OffSetTransaction[] = [];

    try {
      // 0. Recover any stranded SYNCING transactions from previous crash or app restart
      const allHistory = await getTransactionHistory();
      for (const t of allHistory) {
        if (t.status === 'SYNCING') {
          await updateTransaction(t.transactionId, { status: 'PENDING_SYNC' });
        }
      }

      // 1. Retrieve PENDING_SYNC transactions from IndexedDB
      pendingTxList = await getPendingTransactions();

      // 2. Sort by creation time (chronological order)
      pendingTxList.sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );

      this.notify(pendingTxList.length, `Syncing ${pendingTxList.length} transaction(s)...`);

      const fetchImpl = customFetch || (typeof fetch !== 'undefined' ? fetch : (globalThis as any).fetch);
      const shouldPull = options?.enablePull ?? (customFetch === undefined);

      if (pendingTxList.length === 0) {
        let pulled = 0;
        if (shouldPull) {
          try {
            pulled = await this.pullAndSyncIncoming(options?.userVpaOrName, '/api/sync/pull', fetchImpl);
          } catch (e) {
            // ignore
          }
        }
        const now = new Date().toISOString();
        this.setLastSyncedAt(now);
        this.notify(0, pulled > 0 ? `Synced ${pulled} incoming transaction(s)` : 'All transactions synchronized');
        return { synced: 0, duplicates: 0, failed: 0, fraud: 0, pulled };
      }

      let syncedCount = 0;
      let duplicateCount = 0;
      let failedCount = 0;
      let fraudCount = 0;

      for (const tx of pendingTxList) {
        // 3. Mark transaction as SYNCING in IndexedDB
        await updateTransaction(tx.transactionId, {
          status: 'SYNCING',
          lastSyncAttempt: new Date().toISOString(),
        });

        this.notify(pendingTxList.length, `Syncing ${tx.transactionId}...`);

        try {
          // 4. Send transaction to Spring Boot
          const response = await fetchImpl(resolveApiUrl(syncEndpoint), {
            method: 'POST',
            headers: authenticatedHeaders(),
            body: JSON.stringify({
              transactionId: tx.transactionId,
              sender: tx.sender,
              receiver: tx.receiver,
              amount: tx.amount,
              nonce: tx.nonce,
              createdAt: tx.createdAt,
            }),
          });

          if (!response.ok) {
            throw new Error(`Server returned HTTP ${response.status}`);
          }

          const resData = await response.json();
          const backendStatus = resData.status;

          // 5. Process backend response & 6. Update local transaction status
          if (backendStatus === 'SUCCESS') {
            await updateTransaction(tx.transactionId, { status: 'SUCCESS' });
            syncedCount++;
          } else if (backendStatus === 'DUPLICATE') {
            // DUPLICATE: update local status appropriately and do not resend
            await updateTransaction(tx.transactionId, { status: 'SUCCESS' });
            duplicateCount++;
          } else if (backendStatus === 'FRAUD_FLAGGED' || backendStatus === 'FLAGGED' || backendStatus === 'REJECTED') {
            await updateTransaction(tx.transactionId, { status: 'FRAUD_FLAGGED' });
            fraudCount++;
          } else {
            // FAILED: retain transaction and record failure
            await updateTransaction(tx.transactionId, { status: 'FAILED' });
            failedCount++;
          }
        } catch (netErr) {
          console.warn(`Backend unavailable for tx ${tx.transactionId}, returning to PENDING_SYNC:`, netErr);
          // If backend is unavailable:
          // - do not lose transaction
          // - return it to PENDING_SYNC
          // - increment syncAttempts
          await updateTransaction(tx.transactionId, {
            status: 'PENDING_SYNC',
            syncAttempts: (tx.syncAttempts || 0) + 1,
            lastSyncAttempt: new Date().toISOString(),
          });
          failedCount++;
        }
      }

      // 7. Pull incoming transactions from server into offsetDB for the current user
      let pulledCount = 0;
      if (shouldPull) {
        try {
          pulledCount = await this.pullAndSyncIncoming(options?.userVpaOrName, '/api/sync/pull', fetchImpl);
        } catch (pullErr) {
          // non-fatal
        }
      }

      const now = new Date().toISOString();
      this.setLastSyncedAt(now);

      const remainingPending = await getPendingTransactions();
      this.notify(remainingPending.length, `Sync completed. ${syncedCount} settled, ${pulledCount} received.`);

      return {
        synced: syncedCount,
        duplicates: duplicateCount,
        failed: failedCount,
        fraud: fraudCount,
        pulled: pulledCount,
      };
    } finally {
      this.isSyncing = false;
      const count = await getPendingTransactions().then((l) => l.length).catch(() => 0);
      this.notify(count);
    }
  }

  /**
   * Pulls settled transactions from Spring Boot for receiver/sender and
   * saves them into local offsetDB so receiver has full offline history.
   */
  public async pullAndSyncIncoming(
    userVpaOrName?: string,
    pullEndpoint = '/api/sync/pull',
    customFetch?: typeof fetch
  ): Promise<number> {
    const fetchImpl = customFetch || (typeof fetch !== 'undefined' ? fetch : (globalThis as any).fetch);
    try {
      let target = userVpaOrName;
      if (!target) {
        const stored = getStoredUser();
        target = stored?.vpa || stored?.username;
      }
      const url = target ? `${pullEndpoint}?vpa=${encodeURIComponent(target)}` : pullEndpoint;
      const res = await fetchImpl(resolveApiUrl(url), { headers: authenticatedHeaders() });
      if (!res.ok) return 0;
      const data = await res.json();
      const remoteTxs: any[] = Array.isArray(data) ? data : [];
      let imported = 0;

      for (const rx of remoteTxs) {
        const txId = rx.packetHash || `srv_${rx.id}`;
        const existing = await getTransaction(txId);
        if (!existing) {
          const newTx: OffSetTransaction = {
            transactionId: txId,
            sender: rx.senderVpa,
            receiver: rx.receiverVpa,
            amount: Number(rx.amount),
            nonce: rx.nonce || rx.packetHash || `nonce_srv_${rx.id}`,
            createdAt: rx.signedAt || rx.settledAt || new Date().toISOString(),
            status: rx.status === 'SETTLED'
              ? 'SUCCESS'
              : rx.status === 'FLAGGED'
                ? 'FRAUD_FLAGGED'
                : 'FAILED',
            syncAttempts: 1,
            lastSyncAttempt: new Date().toISOString(),
          };
          await saveTransaction(newTx);
          imported++;

          // Credit receiver's local offsetDB wallet when receiving funds
          const stored = getStoredUser();
          const targetUser = userVpaOrName
            ? (userVpaOrName.includes('@') ? userVpaOrName.split('@')[0] : userVpaOrName)
            : stored?.username;
          const targetVpa = userVpaOrName || stored?.vpa;
          const meUser = (targetUser || '').toLowerCase();
          const meVpa = (targetVpa || '').toLowerCase();
          const rxReceiver = (rx.receiverVpa || '').toLowerCase();
          const isReceiver = (meVpa && rxReceiver === meVpa) || (meUser && (rxReceiver === meUser || rxReceiver.startsWith(meUser + '@')));
          if (isReceiver && targetUser && rx.status === 'SETTLED') {
            try {
              await creditWalletBalance(targetUser, Number(rx.amount));
            } catch {
              // ignore
            }
          }
        }
      }
      return imported;
    } catch (e) {
      console.warn('Unable to pull incoming transactions:', e);
      return 0;
    }
  }
}

export const SyncService = new SyncServiceManager();
