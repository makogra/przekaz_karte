import { useEffect } from 'react';

/**
 * Phase 6 (phones): keeps the screen awake while the game screen is mounted so
 * the phone doesn't lock during a player's turn. Uses the Screen Wake Lock API
 * where available; falls back to refresh-lock on the server (unused here) and
 * simply no-ops where the platform doesn't support wake locks (e.g. iOS).
 *
 * Returns nothing; the lock is acquired/released based on the `active` flag.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;

    let lock: WakeLockSentinel | null = null;
    let cancelled = false;

    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (type?: 'screen') => Promise<WakeLockSentinel>;
      };
    };

    async function acquire(): Promise<void> {
      if (cancelled || !nav.wakeLock) return;
      try {
        lock = await nav.wakeLock.request('screen');
        // Re-acquire if the OS releases the lock (e.g. the tab becoming visible
        // again after being hidden).
        lock.addEventListener?.(('release' as never), () => {
          if (!cancelled) void acquire();
        });
      } catch {
        // Wake lock unsupported or denied — the game continues without it.
      }
    }

    void acquire();

    const onVisibility = (): void => {
      if (!cancelled && document.visibilityState === 'visible' && lock) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (lock) {
        void lock.release().catch(() => undefined);
      }
    };
  }, [active]);
}