import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Resource, Slot, UserSlotPosition } from '../lib/client/KairosClient';
import { SlotState, ZERO_ADDRESS, weiToUnits } from '../lib/costs';
import { SLOT_STATE_META, formatEth, shortAddress } from '../lib/format';
import { formatCountdown, formatDuration, formatUnixDateTime } from '../lib/time';
import { useFinePointer, useReducedMotion } from '../lib/usePreferences';
import { useKairos } from '../state/useKairos';
import { BidTide } from './BidTide';
import { CostCurve } from './CostCurve';
import { CloseIcon, SlotStateIcon } from './Icons';
import { TxButton } from './TxButton';

interface BidDrawerProps {
  slot: Slot | null;
  resource: Resource | null;
  position: UserSlotPosition | undefined;
  onClose: () => void;
}

export function BidDrawer({ slot, resource, position, onClose }: BidDrawerProps) {
  const client = useKairos((s) => s.client);
  const address = useKairos((s) => s.address);
  const contractTime = useKairos((s) => s.contractTime);
  const maxVotes = useKairos((s) => s.maxVotes);
  const unit = useKairos((s) => s.unit);
  const txStatuses = useKairos((s) => s.txStatuses);
  const runTx = useKairos((s) => s.runTx);
  const reduced = useReducedMotion();
  const fine = useFinePointer();

  const drawerRef = useRef<HTMLDivElement>(null);
  const spotRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const myVotes = position?.votes ?? 0;
  const myLocked = position?.locked ?? 0n;
  const myRefundable = position?.refundable ?? 0n;

  const minSelectable = Math.min(maxVotes, myVotes + 1);
  const [targetVotes, setTargetVotes] = useState<number>(minSelectable);
  const [targetCostWei, setTargetCostWei] = useState<bigint>(0n);
  const [currentCostWei, setCurrentCostWei] = useState<bigint>(0n);
  const [shakeKey, setShakeKey] = useState(0);

  // Sync default targetVotes when slot or myVotes changes
  useEffect(() => {
    const nextMin = Math.min(maxVotes, myVotes + 1);
    setTargetVotes(nextMin);
  }, [slot?.id, myVotes, maxVotes]);

  // Compute costs via contract/client costOf()
  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    void Promise.all([
      client.costOf(targetVotes),
      myVotes > 0 ? client.costOf(myVotes) : Promise.resolve(0n),
    ]).then(([tCost, cCost]) => {
      if (!cancelled) {
        setTargetCostWei(tCost);
        setCurrentCostWei(cCost);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [client, targetVotes, myVotes]);

  // Capture & restore focus + trap focus inside drawer when a slot opens
  const openSlotKey = slot?.id.toString() ?? null;
  useEffect(() => {
    if (!openSlotKey) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const focusTimer = window.setTimeout(() => {
      const container = drawerRef.current;
      if (!container) return;
      const firstFocusable = container.querySelector<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      firstFocusable?.focus();
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !drawerRef.current) return;
      const focusables = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusables.length === 0) return;
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [openSlotKey, onClose]);

  const slotKeyPrefix = slot ? `slot-${slot.id.toString()}` : '';
  const latestFailureTime = useMemo(() => {
    if (!slotKeyPrefix) return 0;
    return Object.entries(txStatuses)
      .filter(([k, v]) => k.startsWith(slotKeyPrefix) && v.phase === 'failure')
      .reduce((max, [, v]) => Math.max(max, v.updatedAt), 0);
  }, [txStatuses, slotKeyPrefix]);

  useEffect(() => {
    if (latestFailureTime > 0 && !reduced) {
      setShakeKey(latestFailureTime);
    }
  }, [latestFailureTime, reduced]);

  const handleSpotlightMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduced || !fine || !spotRef.current) return;
    const rect = spotRef.current.getBoundingClientRect();
    spotRef.current.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    spotRef.current.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  };

  if (!slot || !resource) return null;

  const meta = SLOT_STATE_META[slot.state];
  const isSteward = resource.steward.toLowerCase() === address.toLowerCase();
  const isBiddingOpen =
    slot.state === SlotState.Bidding && contractTime < Number(slot.biddingEnd);
  const canCloseBidding =
    slot.state === SlotState.Bidding && contractTime >= Number(slot.biddingEnd);
  const deltaWei = targetCostWei > currentCostWei ? targetCostWei - currentCostWei : 0n;
  const deltaUnits = weiToUnits(deltaWei, unit);
  const targetUnits = weiToUnits(targetCostWei, unit);
  const secondPriceWei =
    slot.price > 0n ? slot.price : BigInt(slot.secondVotes * slot.secondVotes) * unit;

  const bidDisabledReason =
    slot.state !== SlotState.Bidding
      ? 'Bidding has already settled'
      : !isBiddingOpen
        ? 'Bidding deadline has passed'
        : myVotes >= maxVotes
          ? `Maximum ${maxVotes} votes reached`
          : null;

  const closeDisabledReason =
    slot.state !== SlotState.Bidding
      ? 'Slot is already closed'
      : !canCloseBidding
        ? `Closes in ${formatCountdown(Number(slot.biddingEnd), contractTime)}`
        : null;

  const checkInDisabledReason = !isSteward
    ? 'Only the steward can check in'
    : slot.state !== SlotState.Awarded
      ? 'Slot must be Awarded to check in'
      : null;

  const noShowDisabledReason = !isSteward
    ? 'Only the steward can mark no-show'
    : slot.state !== SlotState.Awarded
      ? 'Slot must be Awarded'
      : contractTime < Number(slot.start)
        ? `Starts in ${formatCountdown(Number(slot.start), contractTime)}`
        : null;

  const sid = slot.id.toString();

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-40 flex justify-end items-end md:items-stretch">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-ink/70 backdrop-blur-[2px]"
          aria-hidden="true"
        />

        {/* Panel: right drawer on md+, bottom sheet on mobile */}
        <motion.aside
          ref={drawerRef}
          key={shakeKey}
          role="dialog"
          aria-modal="true"
          aria-label={`Slot ${sid} details`}
          initial={reduced ? { opacity: 1 } : { opacity: 0, x: 32 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, x: 32 }}
          transition={{ duration: 0.2 }}
          className={`relative z-50 flex w-full flex-col overflow-y-auto border-line bg-surface shadow-2xl md:h-full md:max-w-[440px] md:border-l max-md:max-h-[88vh] max-md:rounded-t-2xl max-md:border-t ${
            shakeKey > 0 && !reduced ? 'kairos-shake' : ''
          }`}
        >
          {/* Header */}
          <div className="sticky top-0 z-20 flex items-start justify-between border-b border-line bg-surface/95 px-5 py-4 backdrop-blur-sm">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-muted">Slot #{sid}</span>
                <span
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                >
                  <SlotStateIcon state={slot.state} className="h-3.5 w-3.5" />
                  {meta.label}
                </span>
              </div>
              <h2 className="mt-1 font-display text-lg font-semibold text-bone">
                {resource.name}
              </h2>
              <p className="mt-0.5 font-mono text-xs text-muted">
                {formatUnixDateTime(Number(slot.start))} · {formatDuration(resource.slotSeconds)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close slot drawer"
              className="rounded-lg border border-line bg-ink p-1.5 text-muted hover:border-amber/50 hover:text-bone"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-5 p-5">
            {/* Live Countdown & Vessel */}
            <div className="grid grid-cols-[100px_1fr] gap-4 items-stretch rounded-xl border border-line bg-ink/60 p-3.5">
              <BidTide
                topVotes={slot.topVotes}
                secondVotes={slot.secondVotes}
                topBidder={slot.topBidder}
                maxVotes={maxVotes}
              />
              <div className="flex flex-col justify-between text-xs">
                <div>
                  <p className="text-muted">
                    {slot.state === SlotState.Bidding ? 'Bidding closes in' : 'Bidding deadline'}
                  </p>
                  <p className="mt-0.5 font-mono text-base font-semibold text-amber">
                    {slot.state === SlotState.Bidding
                      ? formatCountdown(Number(slot.biddingEnd), contractTime)
                      : formatUnixDateTime(Number(slot.biddingEnd))}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-line/70">
                  <div>
                    <p className="text-muted">Top Bid</p>
                    <p className="font-mono font-semibold text-bone">
                      {slot.topVotes} votes
                    </p>
                    <p className="font-mono text-[11px] text-muted">
                      {slot.topBidder !== ZERO_ADDRESS ? shortAddress(slot.topBidder) : 'None'}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted">2nd / Price</p>
                    <p className="font-mono font-semibold text-bone">
                      {slot.secondVotes} votes
                    </p>
                    <p className="font-mono text-[11px] text-teal">
                      {formatEth(secondPriceWei, 4)} ETH
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* My Position */}
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-line bg-ink/50 p-3 text-xs">
              <div>
                <p className="text-muted">My Votes</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-bone">{myVotes}</p>
              </div>
              <div>
                <p className="text-muted">My Locked</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-bone">
                  {formatEth(myLocked, 4)} <span className="text-[10px] text-muted">ETH</span>
                </p>
              </div>
              <div>
                <p className="text-muted">Refundable</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-teal">
                  {formatEth(myRefundable, 4)} <span className="text-[10px] text-muted">ETH</span>
                </p>
              </div>
            </div>

            {/* Bid Panel with soft spotlight glow */}
            {slot.state === SlotState.Bidding && (
              <div
                ref={spotRef}
                onPointerMove={handleSpotlightMove}
                className="relative overflow-hidden rounded-xl border border-line bg-ink/70 p-4 space-y-3"
                style={{
                  backgroundImage:
                    !reduced && fine
                      ? 'radial-gradient(220px circle at var(--spot-x, 50%) var(--spot-y, 50%), rgba(242, 184, 75, 0.08), transparent 70%)'
                      : undefined,
                }}
              >
                <div className="flex items-center justify-between">
                  <label htmlFor="votes-range" className="text-xs font-medium text-bone">
                    {myVotes > 0 ? 'Raise Quadratic Bid' : 'Place Quadratic Bid'}
                  </label>
                  <span className="font-mono text-xs text-muted">
                    Cost = v² × {formatEth(unit, 3)} ETH
                  </span>
                </div>

                {/* Stepper + Range */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={targetVotes <= minSelectable || !isBiddingOpen}
                    onClick={() => setTargetVotes((v) => Math.max(minSelectable, v - 1))}
                    aria-label="Decrease votes"
                    className="h-9 w-9 rounded-lg border border-line bg-surface text-base font-mono text-bone hover:border-amber/60 disabled:opacity-40"
                  >
                    −
                  </button>
                  <input
                    id="votes-range"
                    type="range"
                    min={minSelectable}
                    max={maxVotes}
                    value={targetVotes}
                    disabled={!isBiddingOpen || myVotes >= maxVotes}
                    onChange={(e) => setTargetVotes(Number(e.target.value))}
                    className="flex-1 accent-amber"
                  />
                  <button
                    type="button"
                    disabled={targetVotes >= maxVotes || !isBiddingOpen}
                    onClick={() => setTargetVotes((v) => Math.min(maxVotes, v + 1))}
                    aria-label="Increase votes"
                    className="h-9 w-9 rounded-lg border border-line bg-surface text-base font-mono text-bone hover:border-amber/60 disabled:opacity-40"
                  >
                    +
                  </button>
                  <span className="w-14 text-right font-mono text-sm font-semibold text-amber">
                    {targetVotes}v
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-line/70 bg-surface/60 px-3 py-2 text-xs">
                  <div>
                    <p className="text-muted">Total at {targetVotes} votes</p>
                    <p className="font-mono text-bone">
                      {targetUnits} units ({formatEth(targetCostWei, 4)} ETH)
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-muted">Pay now</p>
                    <p className="font-mono font-semibold text-amber">
                      {deltaUnits} units ({formatEth(deltaWei, 4)} ETH)
                    </p>
                  </div>
                </div>

                <CostCurve
                  maxVotes={maxVotes}
                  selectedVotes={targetVotes}
                  currentVotes={myVotes}
                  topVotes={slot.topVotes}
                />

                <TxButton
                  txKey={`${sid}-bid`}
                  variant="primary"
                  className="w-full"
                  disabledReason={bidDisabledReason}
                  onClick={async () => {
                    await runTx(
                      `${sid}-bid`,
                      `Bid ${targetVotes} votes on Slot #${sid}`,
                      (c, cb) => c.placeBid(slot.id, targetVotes, cb),
                      { affectedSlotId: sid },
                    );
                  }}
                >
                  {myVotes > 0
                    ? `Raise to ${targetVotes} Votes (+${formatEth(deltaWei, 3)} ETH)`
                    : `Bid ${targetVotes} Votes (${formatEth(deltaWei, 3)} ETH)`}
                </TxButton>
              </div>
            )}

            {/* Settlement & Steward Controls */}
            <div className="space-y-3 rounded-xl border border-line bg-ink/50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                Settlement & Actions
              </p>

              <div className="flex flex-col gap-3">
                {slot.state === SlotState.Bidding && (
                  <TxButton
                    txKey={`${sid}-close`}
                    variant="secondary"
                    className="w-full"
                    disabledReason={closeDisabledReason}
                    onClick={async () => {
                      await runTx(
                        `${sid}-close`,
                        `Close bidding on Slot #${sid}`,
                        (c, cb) => c.closeBidding(slot.id, cb),
                        { affectedSlotId: sid },
                      );
                    }}
                  >
                    Close Bidding
                  </TxButton>
                )}

                {myRefundable > 0n && (
                  <TxButton
                    txKey={`${sid}-refund`}
                    variant="teal"
                    className="w-full"
                    onClick={async () => {
                      await runTx(
                        `${sid}-refund`,
                        `Claim ${formatEth(myRefundable, 4)} ETH refund`,
                        (c, cb) => c.claimRefund(slot.id, cb),
                        { affectedSlotId: sid },
                      );
                    }}
                  >
                    Claim Refund ({formatEth(myRefundable, 4)} ETH)
                  </TxButton>
                )}

                {slot.state === SlotState.Awarded && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <TxButton
                      txKey={`${sid}-checkin`}
                      variant="teal"
                      className="w-full"
                      disabledReason={checkInDisabledReason}
                      onClick={async () => {
                        await runTx(
                          `${sid}-checkin`,
                          `Check in winner on Slot #${sid}`,
                          (c, cb) => c.checkIn(slot.id, cb),
                          { affectedSlotId: sid },
                        );
                      }}
                    >
                      Check In Winner
                    </TxButton>
                    <TxButton
                      txKey={`${sid}-noshow`}
                      variant="danger"
                      className="w-full"
                      disabledReason={noShowDisabledReason}
                      onClick={async () => {
                        await runTx(
                          `${sid}-noshow`,
                          `Mark no-show on Slot #${sid}`,
                          (c, cb) => c.markNoShow(slot.id, cb),
                          { affectedSlotId: sid },
                        );
                      }}
                    >
                      Mark No-Show
                    </TxButton>
                  </div>
                )}

                {slot.state !== SlotState.Bidding &&
                  slot.state !== SlotState.Awarded &&
                  myRefundable === 0n && (
                    <p className="text-xs text-muted">
                      {slot.state === SlotState.Attended
                        ? 'Winner checked in and all eligible refunds for your account have been settled.'
                        : slot.state === SlotState.Forfeited
                          ? 'Winner forfeited locked stake to the resource commons.'
                          : 'No bids were placed before the deadline.'}
                    </p>
                  )}
              </div>
            </div>
          </div>
        </motion.aside>
      </div>
    </AnimatePresence>
  );
}
