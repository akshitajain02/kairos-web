import { motion } from 'motion/react';
import { useMemo } from 'react';
import type { KairosEvent, Resource, Slot, UserSlotPosition } from '../lib/client/KairosClient';
import { formatEth, shortHash } from '../lib/format';
import { formatUnixDateTime } from '../lib/time';
import { useReducedMotion } from '../lib/usePreferences';
import { useKairos } from '../state/useKairos';
import { AlertTriangleIcon, AwardIcon, CheckCircleIcon, ClockDialIcon } from './Icons';
import { TxButton } from './TxButton';

interface ActivityTimelineProps {
  address: string;
  events: KairosEvent[];
  slots: Slot[];
  resources: Resource[];
  positions: Record<string, UserSlotPosition>;
}

interface TimelineEntry {
  key: string;
  slotId: bigint;
  blockNumber: number;
  txHash: string;
  kind: 'bid' | 'won' | 'lost' | 'refund' | 'checkin' | 'forfeit';
  title: string;
  detail: string;
}

export function ActivityTimeline({
  address,
  events,
  slots,
  resources,
  positions,
}: ActivityTimelineProps) {
  const runTx = useKairos((s) => s.runTx);
  const reduced = useReducedMotion();

  const slotMap = useMemo(() => {
    const m = new Map<string, Slot>();
    for (const s of slots) m.set(s.id.toString(), s);
    return m;
  }, [slots]);

  const resourceMap = useMemo(() => {
    const m = new Map<string, Resource>();
    for (const r of resources) m.set(r.id.toString(), r);
    return m;
  }, [resources]);

  const entries = useMemo(() => {
    const me = address.toLowerCase();
    const myBidSlotIds = new Set<string>();
    for (const ev of events) {
      if (ev.type === 'BidPlaced' && ev.bidder.toLowerCase() === me) {
        myBidSlotIds.add(ev.slotId.toString());
      }
    }

    const list: TimelineEntry[] = [];
    for (let idx = 0; idx < events.length; idx += 1) {
      const ev = events[idx]!;
      if (!('slotId' in ev)) continue;
      const sid = ev.slotId.toString();
      const slot = slotMap.get(sid);
      const resName = slot
        ? (resourceMap.get(slot.resourceId.toString())?.name ?? `Resource #${slot.resourceId.toString()}`)
        : `Slot #${sid}`;
      const timeText = slot ? formatUnixDateTime(Number(slot.start)) : '';

      if (ev.type === 'BidPlaced' && ev.bidder.toLowerCase() === me) {
        list.push({
          key: `${ev.txHash}-bid-${idx}`,
          slotId: ev.slotId,
          blockNumber: ev.blockNumber,
          txHash: ev.txHash,
          kind: 'bid',
          title: `Placed ${ev.votes} votes on ${resName}`,
          detail: `Slot #${sid}${timeText ? ` · ${timeText}` : ''}${ev.newTop ? ' · Took lead' : ''}`,
        });
      } else if (ev.type === 'BiddingClosed' && myBidSlotIds.has(sid)) {
        const won = ev.winner.toLowerCase() === me;
        list.push({
          key: `${ev.txHash}-close-${idx}`,
          slotId: ev.slotId,
          blockNumber: ev.blockNumber,
          txHash: ev.txHash,
          kind: won ? 'won' : 'lost',
          title: won ? `Won Slot #${sid} (${resName})` : `Outbid on Slot #${sid} (${resName})`,
          detail: won
            ? `Second-price locked at ${formatEth(ev.price, 4)} ETH`
            : `Winner settled at ${formatEth(ev.price, 4)} ETH — full stake refundable`,
        });
      } else if (ev.type === 'RefundClaimed' && ev.user.toLowerCase() === me) {
        list.push({
          key: `${ev.txHash}-ref-${idx}`,
          slotId: ev.slotId,
          blockNumber: ev.blockNumber,
          txHash: ev.txHash,
          kind: 'refund',
          title: `Claimed ${formatEth(ev.amount, 4)} ETH refund`,
          detail: `Slot #${sid} (${resName})`,
        });
      } else if (ev.type === 'CheckedIn' && ev.winner.toLowerCase() === me) {
        list.push({
          key: `${ev.txHash}-chk-${idx}`,
          slotId: ev.slotId,
          blockNumber: ev.blockNumber,
          txHash: ev.txHash,
          kind: 'checkin',
          title: `Checked in for ${resName}`,
          detail: `Slot #${sid} · Excess stake unlocked`,
        });
      } else if (ev.type === 'NoShowForfeited' && ev.winner.toLowerCase() === me) {
        list.push({
          key: `${ev.txHash}-forf-${idx}`,
          slotId: ev.slotId,
          blockNumber: ev.blockNumber,
          txHash: ev.txHash,
          kind: 'forfeit',
          title: `No-show forfeited ${formatEth(ev.amount, 4)} ETH`,
          detail: `Slot #${sid} (${resName}) transferred to resource commons`,
        });
      }
    }

    return list.reverse();
  }, [address, events, slotMap, resourceMap]);

  if (entries.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-muted">
        No activity recorded for this account yet. Place a bid on the Board to see your timeline.
      </div>
    );
  }

  return (
    <ol className="relative ml-3 border-l border-line space-y-5 pl-6">
      {entries.map((entry, idx) => {
        const sid = entry.slotId.toString();
        const refAmount = positions[sid]?.refundable ?? 0n;
        const showInlineRefund =
          refAmount > 0n && (entry.kind === 'lost' || entry.kind === 'checkin' || entry.kind === 'won');

        const dotClass =
          entry.kind === 'won' || entry.kind === 'checkin' || entry.kind === 'refund'
            ? 'border-teal bg-teal/20 text-teal'
            : entry.kind === 'forfeit'
              ? 'border-coral bg-coral/20 text-coral'
              : entry.kind === 'lost'
                ? 'border-violet bg-violet/20 text-violet'
                : 'border-amber bg-amber/20 text-amber';

        return (
          <motion.li
            key={entry.key}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: reduced ? 0 : Math.min(idx * 0.03, 0.25) }}
            className="relative rounded-xl border border-line bg-surface/90 p-4"
          >
            <span
              aria-hidden="true"
              className={`absolute -left-[35px] top-4 flex h-6 w-6 items-center justify-center rounded-full border ${dotClass}`}
            >
              {entry.kind === 'bid' && <ClockDialIcon className="h-3.5 w-3.5" />}
              {entry.kind === 'won' && <AwardIcon className="h-3.5 w-3.5" />}
              {(entry.kind === 'refund' || entry.kind === 'checkin') && (
                <CheckCircleIcon className="h-3.5 w-3.5" />
              )}
              {(entry.kind === 'forfeit' || entry.kind === 'lost') && (
                <AlertTriangleIcon className="h-3.5 w-3.5" />
              )}
            </span>

            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-bone">{entry.title}</p>
                <p className="mt-0.5 text-xs text-muted">{entry.detail}</p>
                <p className="mt-1.5 font-mono text-[11px] text-muted">
                  Block #{entry.blockNumber} · {shortHash(entry.txHash)}
                </p>
              </div>

              {showInlineRefund && (
                <TxButton
                  txKey={`activity-refund-${sid}`}
                  variant="teal"
                  onClick={async () => {
                    await runTx(
                      `activity-refund-${sid}`,
                      `Claim ${formatEth(refAmount, 4)} ETH refund`,
                      (c, cb) => c.claimRefund(entry.slotId, cb),
                      { affectedSlotId: sid },
                    );
                  }}
                >
                  Claim Refund ({formatEth(refAmount, 4)} ETH)
                </TxButton>
              )}
            </div>
          </motion.li>
        );
      })}
    </ol>
  );
}
