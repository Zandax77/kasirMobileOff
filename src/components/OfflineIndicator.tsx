import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="no-print ios-glass-subtle flex items-center justify-center gap-2 border-b border-amber-200/70 bg-amber-50/75 px-4 py-1.5 text-xs font-semibold text-amber-900">
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700" />
      <span>Mode Offline · SQLite Aktif</span>
    </div>
  );
};
