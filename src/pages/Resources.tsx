import { useNavigate } from 'react-router-dom';
import { ClockDialIcon, VesselIcon } from '../components/Icons';
import { Skeleton } from '../components/Skeleton';
import { TiltCard } from '../components/TiltCard';
import { SlotState } from '../lib/costs';
import { formatEth, shortAddress } from '../lib/format';
import { formatDuration } from '../lib/time';
import { useKairos } from '../state/useKairos';

export default function Resources() {
  const navigate = useNavigate();
  const loading = useKairos((s) => s.loading);
  const resources = useKairos((s) => s.resources);
  const slots = useKairos((s) => s.slots);
  const commonsByResource = useKairos((s) => s.commonsByResource);
  const contractTime = useKairos((s) => s.contractTime);
  const setSelectedResourceId = useKairos((s) => s.setSelectedResourceId);

  const openResource = (id: bigint) => {
    setSelectedResourceId(id.toString());
    navigate('/board');
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-amber">
            Observatory Catalog
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-bone">
            Shared Resources
          </h1>
          <p className="mt-1 text-sm text-muted">
            Select a resource instrument to inspect its weekly auction board and place bids.
          </p>
        </div>
        <span className="font-mono text-xs text-muted">
          {resources.length} active {resources.length === 1 ? 'resource' : 'resources'}
        </span>
      </div>

      {loading ? (
        <div className="flex gap-5 overflow-x-auto pb-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton key={idx} className="h-56 w-80 shrink-0" />
          ))}
        </div>
      ) : resources.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-10 text-center text-sm text-muted">
          No resources created yet. Switch to a Steward account and open the Steward Console to add one.
        </div>
      ) : (
        <div className="flex gap-5 overflow-x-auto pb-4 snap-x snap-mandatory">
          {resources.map((res) => {
            const rid = res.id.toString();
            const resSlots = slots.filter((s) => s.resourceId === res.id);
            const openCount = resSlots.filter(
              (s) => s.state === SlotState.Bidding && contractTime < Number(s.biddingEnd),
            ).length;
            const commonsWei = commonsByResource[rid] ?? 0n;

            return (
              <TiltCard
                key={rid}
                onClick={() => openResource(res.id)}
                className="w-80 shrink-0 snap-start cursor-pointer rounded-2xl border border-line bg-surface p-5 hover:border-amber/70 focus-visible:outline-amber"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-md border border-line bg-ink px-2 py-0.5 font-mono text-[11px] text-muted">
                    #{rid} · {formatDuration(res.slotSeconds)} slots
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      openCount > 0
                        ? 'border-amber/50 bg-amber/15 text-amber'
                        : 'border-line bg-ink text-muted'
                    }`}
                  >
                    <ClockDialIcon className="h-3 w-3" />
                    {openCount} open
                  </span>
                </div>

                <h2 className="mt-4 font-display text-xl font-semibold text-bone">
                  {res.name}
                </h2>

                <p className="mt-1.5 font-mono text-xs text-muted">
                  Steward: <span className="text-bone">{shortAddress(res.steward)}</span>
                </p>

                <div className="mt-6 flex items-center justify-between border-t border-line pt-4 text-xs">
                  <div className="flex items-center gap-1.5 text-muted">
                    <VesselIcon className="h-4 w-4 text-amber" />
                    <span>Commons</span>
                  </div>
                  <span className="font-mono font-semibold text-amber">
                    {formatEth(commonsWei, 4)} ETH
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs text-teal">
                  <span>{resSlots.length} total slots</span>
                  <span>Open Board →</span>
                </div>
              </TiltCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
