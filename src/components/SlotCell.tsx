import { useState } from 'react';
import type { Slot } from '../lib/client/KairosClient';
import { SlotState } from '../lib/costs';
import { SLOT_STATE_META, formatEth } from '../lib/format';
import { formatCountdown, formatUnixHour } from '../lib/time';
import { useFinePointer, useReducedMotion } from '../lib/usePreferences';
import { BidTide } from './BidTide';
import { SlotStateIcon } from './Icons';

interface SlotCellProps {
  slot: Slot;
  slotDurationSeconds: number;
  contractTime: number;
  myVotes: number;
  maxVotes: number;
  isSelected: boolean;
  isPulsed: boolean;
  isLensHovered: boolean;
  onSelect: () => void;
  onKeyNavigate?: (dir: 'up' | 'down' | 'left' | 'right') => void;
  buttonRef?: (el: HTMLButtonElement | null) => void;
}

export function SlotCell({
  slot,
  slotDurationSeconds,
  contractTime,
  myVotes,
  maxVotes,
  isSelected,
  isPulsed,
  isLensHovered,
  onSelect,
  onKeyNavigate,
  buttonRef,
}: SlotCellProps) {
  const meta = SLOT_STATE_META[slot.state];
  const fine = useFinePointer();
  const reduced = useReducedMotion();
  const [tapRipple, setTapRipple] = useState(false);

  const startSec = Number(slot.start);
  const endSec = startSec + slotDurationSeconds;
  const biddingEndSec = Number(slot.biddingEnd);
  const isBiddingPastDeadline =
    slot.state === SlotState.Bidding && contractTime >= biddingEndSec;

  const currentSecondCostWei =
    slot.price > 0n
      ? slot.price
      : BigInt(slot.secondVotes * slot.secondVotes) * 1_000_000_000_000_000n;

  const handleClick = () => {
    if (!fine && !reduced) {
      setTapRipple(true);
      window.setTimeout(() => setTapRipple(false), 380);
    }
    onSelect();
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      data-slot-id={slot.id.toString()}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (!onKeyNavigate) return;
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          onKeyNavigate('up');
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          onKeyNavigate('down');
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onKeyNavigate('left');
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          onKeyNavigate('right');
        }
      }}
      aria-label={`Slot ${slot.id.toString()}, ${formatUnixHour(startSec)} to ${formatUnixHour(endSec)}, ${meta.label}, top ${slot.topVotes} votes`}
      className={`group relative flex w-full flex-col justify-between overflow-hidden rounded-xl border p-2.5 text-left transition-transform duration-150 will-change-transform ${
        isSelected
          ? 'border-amber bg-surface ring-1 ring-amber/60'
          : 'border-line bg-surface/90 hover:border-amber/50'
      } ${isLensHovered && !reduced ? 'scale-[1.03] z-10' : ''} ${
        isPulsed && !reduced ? 'kairos-amber-pulse' : ''
      }`}
    >
      {/* Bid Tide background vessel */}
      <div className="pointer-events-none absolute inset-1 opacity-75">
        <BidTide
          compact
          topVotes={slot.topVotes}
          secondVotes={slot.secondVotes}
          topBidder={slot.topBidder}
          maxVotes={maxVotes}
        />
      </div>

      {/* Tap ripple on touch devices */}
      {tapRipple && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-xl border-2 border-amber/70 animate-ping"
        />
      )}

      <div className="relative z-10 flex items-center justify-between gap-1.5">
        <span className="font-mono text-[11px] font-semibold text-bone">
          {formatUnixHour(startSec)}–{formatUnixHour(endSec)}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
        >
          <SlotStateIcon state={slot.state} className="h-3 w-3" />
          <span>{isBiddingPastDeadline ? 'Ready to Close' : meta.shortLabel}</span>
        </span>
      </div>

      <div className="relative z-10 mt-3 flex items-end justify-between gap-2">
        <div>
          <p className="font-mono text-xs font-semibold text-bone">
            {slot.topVotes > 0 ? `${slot.topVotes}v` : '0v'}
            <span className="ml-1 text-[11px] font-normal text-muted">
              / {slot.secondVotes}v 2nd
            </span>
          </p>
          <p className="font-mono text-[10px] text-muted">
            {slot.state === SlotState.Bidding
              ? isBiddingPastDeadline
                ? 'Deadline passed'
                : formatCountdown(biddingEndSec, contractTime)
              : `${formatEth(currentSecondCostWei, 3)} ETH`}
          </p>
        </div>

        {myVotes > 0 && (
          <span className="rounded bg-teal/20 border border-teal/40 px-1.5 py-0.5 font-mono text-[10px] font-medium text-teal">
            You: {myVotes}v
          </span>
        )}
      </div>
    </button>
  );
}
