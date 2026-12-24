import { useEffect, useRef } from 'react';
import { CONFIG } from '../config';

/**
 * One AdSense display unit. Renders nothing unless VITE_ADSENSE_CLIENT and the slot id are set,
 * so development and un-approved sites show no ads and load no ad code.
 */
export function AdSlot({ slot }: { slot: string }) {
  const pushed = useRef(false);
  const enabled = !!CONFIG.adsense.client && !!slot;
  useEffect(() => {
    if (!enabled || pushed.current) return;
    pushed.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      /* ad blockers or a not-yet-approved site: leave the space empty */
    }
  }, [enabled]);
  if (!enabled) return null;
  return (
    <aside className="ad" aria-label="Advertisement">
      <span className="ad__label">Advertisement</span>
      <ins
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-client={CONFIG.adsense.client}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}
