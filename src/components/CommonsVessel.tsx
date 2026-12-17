import { motion } from 'motion/react';
import { formatEth, shortAddress } from '../lib/format';
import { useReducedMotion } from '../lib/usePreferences';
import type { Resource } from '../lib/client/KairosClient';

interface CommonsVesselProps {
  resource: Resource;
  balanceWei: bigint;
  maxBalanceWei: bigint;
}

export function CommonsVessel({
  resource,
  balanceWei,
  maxBalanceWei,
}: CommonsVesselProps) {
  const reduced = useReducedMotion();
  const ratio =
    maxBalanceWei > 0n
      ? Math.max(0.06, Math.min(1, Number(balanceWei) / Number(maxBalanceWei)))
      : 0;

  return (
    <div className="flex items-center gap-4 rounded-xl border border-line bg-surface p-4">
      <div
        aria-hidden="true"
        className="relative h-28 w-16 shrink-0 overflow-hidden rounded-b-2xl rounded-t-md border-2 border-line bg-ink"
      >
        <motion.div
          className="absolute inset-0 origin-bottom bg-amber/35 will-change-transform"
          initial={false}
          animate={{ scaleY: balanceWei > 0n ? ratio : 0 }}
          transition={
            reduced
              ? { duration: 0 }
              : { type: 'spring', stiffness: 160, damping: 20 }
          }
        >
          <div className="h-0.5 w-full bg-amber" />
        </motion.div>

        {/* Calibration tick marks */}
        <div className="pointer-events-none absolute inset-y-2 left-1 flex flex-col justify-between">
          <span className="h-px w-2 bg-line" />
          <span className="h-px w-3 bg-line" />
          <span className="h-px w-2 bg-line" />
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <p className="font-mono text-[11px] text-muted">Resource #{resource.id.toString()}</p>
        <h3 className="truncate font-display text-lg font-semibold text-bone">
          {resource.name}
        </h3>
        <p className="mt-1 font-mono text-xs text-muted">
          Steward: {shortAddress(resource.steward)}
        </p>
        <p className="mt-2 font-mono text-lg font-semibold text-amber">
          {formatEth(balanceWei, 4)} <span className="text-xs font-normal text-muted">ETH</span>
        </p>
      </div>
    </div>
  );
}
