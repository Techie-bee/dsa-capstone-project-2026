import { useEffect, useMemo, useState } from 'react';

export function useCountdown(expiresAt, serverNow) {
  const skew = useMemo(() => (serverNow ? Date.parse(serverNow) - Date.now() : 0), [serverNow]);
  const compute = () => (expiresAt ? Math.max(0, Date.parse(expiresAt) - (Date.now() + skew)) : null);
  const [msLeft, setMsLeft] = useState(compute);

  useEffect(() => {
    setMsLeft(compute());
    if (!expiresAt) return undefined;
    const tick = () => setMsLeft(compute());
    const id = setInterval(tick, 500);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiresAt, skew]);

  const secs = msLeft == null ? null : Math.ceil(msLeft / 1000);
  const label = secs == null ? '' : `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
  return { msLeft, expired: msLeft === 0, label };
}
