import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useReducedMotion } from '../lib/usePreferences';
import { useKairos } from '../state/useKairos';

interface CoinCoords {
  id: string;
  kind: 'forfeit' | 'refund';
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

export function SettlementCoinFx() {
  const settlementFx = useKairos((s) => s.settlementFx);
  const clearSettlementFx = useKairos((s) => s.clearSettlementFx);
  const reduced = useReducedMotion();
  const [coords, setCoords] = useState<CoinCoords | null>(null);

  useEffect(() => {
    if (!settlementFx) return;
    if (reduced) {
      clearSettlementFx(settlementFx.id);
      return;
    }

    const srcEl = document.querySelector(`[data-slot-id="${settlementFx.slotId}"]`);
    const targetId =
      settlementFx.kind === 'forfeit' ? 'nav-commons-indicator' : 'header-balance-chip';
    const dstEl = document.getElementById(targetId);

    if (!dstEl) {
      clearSettlementFx(settlementFx.id);
      return;
    }

    const srcRect = srcEl?.getBoundingClientRect();
    const dstRect = dstEl.getBoundingClientRect();

    const fromX = srcRect ? srcRect.left + srcRect.width / 2 : window.innerWidth / 2;
    const fromY = srcRect ? srcRect.top + srcRect.height / 2 : window.innerHeight / 2;
    const toX = dstRect.left + dstRect.width / 2;
    const toY = dstRect.top + dstRect.height / 2;

    setCoords({
      id: settlementFx.id,
      kind: settlementFx.kind,
      fromX,
      fromY,
      toX,
      toY,
    });

    const timer = window.setTimeout(() => {
      setCoords(null);
      clearSettlementFx(settlementFx.id);
    }, 750);

    return () => window.clearTimeout(timer);
  }, [settlementFx, reduced, clearSettlementFx]);

  if (!coords) return null;

  return (
    <motion.div
      key={coords.id}
      aria-hidden="true"
      initial={{
        x: coords.fromX - 8,
        y: coords.fromY - 8,
        scale: 1.2,
        opacity: 1,
      }}
      animate={{
        x: coords.toX - 8,
        y: coords.toY - 8,
        scale: 0.7,
        opacity: 0.25,
      }}
      transition={{ duration: 0.68, ease: [0.22, 1, 0.36, 1] }}
      className={`pointer-events-none fixed top-0 left-0 z-50 h-4 w-4 rounded-full border-2 shadow-lg ${
        coords.kind === 'forfeit'
          ? 'border-coral bg-amber'
          : 'border-teal bg-teal'
      }`}
    />
  );
}
