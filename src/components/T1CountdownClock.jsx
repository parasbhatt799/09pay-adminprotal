import React, { useState, useEffect } from 'react';
import { formatT1SettlementCountdown, settleDueT1Payments } from '../lib/supabase';

/**
 * Isolated 1-second countdown span so parent cards (e.g. iPhone mockup) never re-render every second.
 */
export function T1CountdownClock({ nextHoldingAt = null, userId = null, t1WalletBalance = 0, onSettled }) {
  const [countdown, setCountdown] = useState(() => formatT1SettlementCountdown(nextHoldingAt));

  useEffect(() => {
    const tick = () => {
      const res = formatT1SettlementCountdown(nextHoldingAt);
      setCountdown(res);
      if (res.isDue && t1WalletBalance > 0 && userId) {
        settleDueT1Payments(userId)
          .then((s) => {
            if (s?.settledCount > 0 && onSettled) onSettled();
          })
          .catch(() => null);
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [nextHoldingAt, t1WalletBalance, userId]);

  return (
    <strong style={{ fontFamily: 'var(--font-mono)', color: '#fde047' }}>
      {countdown.formatted}
    </strong>
  );
}
