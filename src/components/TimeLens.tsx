import type { Slot } from '../lib/client/KairosClient';
import { SlotState } from '../lib/costs';
import { formatEth } from '../lib/format';
import { formatCountdown } from '../lib/time';
import { CostCurve } from './CostCurve';

interface TimeLensProps {
  visible: boolean;
  dwell: boolean;
  x: number;
  y: number;
  hoveredSlot: Slot | null;
  contractTime: number;
  maxVotes: number;
}

/**
 * Circular observatory lens following the pointer over the Board grid.
 * Uses only transform & opacity to avoid layout thrashing.
 */
export function TimeLens({
  visible,
  dwell,
  x,
  y,
  hoveredSlot,
  contractTime,
  maxVotes,
}: TimeLensProps) {
  if (!visible || !hoveredSlot) return null;

  const size = dwell ? 212 : 160;
  const countdown =
    hoveredSlot.state === SlotState.Bidding
      ? formatCountdown(Number(hoveredSlot.biddingEnd), contractTime)
      : 'Closed';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 z-30 will-change-transform transition-[opacity] duration-150"
      style={{
        transform: `translate3d(${(x - size / 2).toFixed(1)}px, ${(y - size / 2).toFixed(1)}px, 0)`,
        opacity: visible ? 1 : 0,
      }}
    >
      <div
        className="flex flex-col justify-between rounded-full border border-amber/60 bg-ink/95 p-4 shadow-2xl transition-transform duration-200"
        style={{
          width: `${size}px`,
          height: `${size}px`,
          transform: dwell ? 'scale(1)' : 'scale(0.96)',
        }}
      >
        <div className="text-center">
          <p className="font-mono text-[10px] uppercase tracking-wider text-amber">
            Slot #{hoveredSlot.id.toString()}
          </p>
          <p className="mt-0.5 font-mono text-xs font-semibold text-bone">
            {hoveredSlot.topVotes} top · {hoveredSlot.secondVotes} 2nd
          </p>
          <p className="font-mono text-[11px] text-muted">
            {formatEth(hoveredSlot.price > 0n ? hoveredSlot.price : BigInt(hoveredSlot.secondVotes * hoveredSlot.secondVotes) * 1_000_000_000_000_000n, 3)} ETH
          </p>
        </div>

        {dwell ? (
          <div className="my-1 px-1">
            <CostCurve
              mini
              maxVotes={maxVotes}
              topVotes={hoveredSlot.topVotes}
              selectedVotes={hoveredSlot.secondVotes}
            />
          </div>
        ) : null}

        <p className="text-center font-mono text-[10px] text-teal">
          {hoveredSlot.state === SlotState.Bidding ? `Closes ${countdown}` : 'Settled'}
        </p>
      </div>
    </div>
  );
}
