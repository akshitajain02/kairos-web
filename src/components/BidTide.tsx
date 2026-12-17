import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { MAX_VOTES, ZERO_ADDRESS } from '../lib/costs';
import { colorFromAddress } from '../lib/format';
import { useReducedMotion } from '../lib/usePreferences';

interface BidTideProps {
  topVotes: number;
  secondVotes: number;
  topBidder: string;
  maxVotes?: number;
  compact?: boolean;
}

export function BidTide({
  topVotes,
  secondVotes,
  topBidder,
  maxVotes = MAX_VOTES,
  compact = false,
}: BidTideProps) {
  const reduced = useReducedMotion();
  const prevTopBidderRef = useRef<string>(topBidder);
  const [rippleKey, setRippleKey] = useState(0);

  useEffect(() => {
    if (
      prevTopBidderRef.current.toLowerCase() !== topBidder.toLowerCase() &&
      topBidder.toLowerCase() !== ZERO_ADDRESS.toLowerCase()
    ) {
      setRippleKey((k) => k + 1);
    }
    prevTopBidderRef.current = topBidder;
  }, [topBidder]);

  const fillRatio = Math.max(0, Math.min(1, topVotes / Math.max(1, maxVotes)));
  const priceRatio = Math.max(0, Math.min(1, secondVotes / Math.max(1, maxVotes)));
  const liquidColor =
    topVotes > 0 ? colorFromAddress(topBidder, 56) : 'rgba(154, 160, 180, 0.2)';

  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden rounded-lg border border-line/70 bg-ink/80 ${
        compact ? 'h-full w-full' : 'h-28 w-full'
      }`}
    >
      {/* Liquid fill driven strictly by transform: scaleY (no height layout thrashing) */}
      <motion.div
        className="absolute inset-0 origin-bottom will-change-transform"
        initial={false}
        animate={{ scaleY: fillRatio }}
        transition={
          reduced
            ? { duration: 0 }
            : { type: 'spring', stiffness: 210, damping: 22, mass: 0.9 }
        }
        style={{
          backgroundColor: liquidColor,
          opacity: topVotes > 0 ? 0.34 : 0.12,
        }}
      />

      {/* Surface meniscus highlight */}
      {topVotes > 0 && (
        <motion.div
          className="absolute inset-x-0 bottom-0 h-full origin-bottom pointer-events-none"
          initial={false}
          animate={{ scaleY: fillRatio }}
          transition={
            reduced
              ? { duration: 0 }
              : { type: 'spring', stiffness: 210, damping: 22, mass: 0.9 }
          }
        >
          <div
            className="h-0.5 w-full"
            style={{ backgroundColor: liquidColor, opacity: 0.95 }}
          />
        </motion.div>
      )}

      {/* Ripple when top bidder changes */}
      {!reduced && rippleKey > 0 && (
        <motion.div
          key={rippleKey}
          initial={{ opacity: 0.65, scale: 0.5 }}
          animate={{ opacity: 0, scale: 1.45 }}
          transition={{ duration: 0.65, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-0 rounded-lg border-2"
          style={{ borderColor: liquidColor }}
        />
      )}

      {/* Second-price dashed line (secondVotes / maxVotes from bottom) */}
      {secondVotes > 0 && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-full"
          style={{
            transform: `translateY(${((1 - priceRatio) * 100).toFixed(2)}%)`,
          }}
        >
          <div className="border-t border-dashed border-bone/80" />
        </div>
      )}
    </div>
  );
}
