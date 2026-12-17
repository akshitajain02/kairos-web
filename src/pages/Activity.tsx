import { useMemo } from 'react';
import { ActivityTimeline } from '../components/ActivityTimeline';
import { Skeleton } from '../components/Skeleton';
import { SlotState } from '../lib/costs';
import { formatEth, shortAddress } from '../lib/format';
import { useKairos } from '../state/useKairos';

export default function Activity() {
  const loading = useKairos((s) => s.loading);
  const address = useKairos((s) => s.address);
  const events = useKairos((s) => s.events);
  const slots = useKairos((s) => s.slots);
  const resources = useKairos((s) => s.resources);
  const positions = useKairos((s) => s.positions);

  const summary = useMemo(() => {
    let totalLocked = 0n;
    let totalRefundable = 0n;
    let activeBids = 0;

    for (const s of slots) {
      const pos = positions[s.id.toString()];
      if (!pos) continue;
      totalLocked += pos.locked;
      totalRefundable += pos.refundable;
      if (pos.votes > 0 && s.state === SlotState.Bidding) {
        activeBids += 1;
      }
    }
    return { totalLocked, totalRefundable, activeBids };
  }, [slots, positions]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-amber">
          Ledger History
        </p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-bone">
          My Activity
        </h1>
        <p className="mt-1 font-mono text-xs text-muted">
          Account: {shortAddress(address)}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-xs text-muted">Active Open Bids</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-amber">
            {summary.activeBids}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-xs text-muted">Currently Locked</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-bone">
            {formatEth(summary.totalLocked, 4)}{' '}
            <span className="text-xs font-normal text-muted">ETH</span>
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-xs text-muted">Claimable Refunds</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-teal">
            {formatEth(summary.totalRefundable, 4)}{' '}
            <span className="text-xs font-normal text-muted">ETH</span>
          </p>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : (
        <ActivityTimeline
          address={address}
          events={events}
          slots={slots}
          resources={resources}
          positions={positions}
        />
      )}
    </div>
  );
}
