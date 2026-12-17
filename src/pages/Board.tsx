import { useMemo } from 'react';
import { BidDrawer } from '../components/BidDrawer';
import { SlotStateIcon } from '../components/Icons';
import { SlotBoard } from '../components/SlotBoard';
import { SlotState } from '../lib/costs';
import { SLOT_STATE_META, formatEth, shortAddress } from '../lib/format';
import { formatUnixDateTime } from '../lib/time';
import { useKairos } from '../state/useKairos';

const LEGEND_STATES: SlotState[] = [
  SlotState.Bidding,
  SlotState.Awarded,
  SlotState.Attended,
  SlotState.Forfeited,
  SlotState.NoBids,
];

export default function Board() {
  const loading = useKairos((s) => s.loading);
  const resources = useKairos((s) => s.resources);
  const slots = useKairos((s) => s.slots);
  const positions = useKairos((s) => s.positions);
  const commonsByResource = useKairos((s) => s.commonsByResource);
  const contractTime = useKairos((s) => s.contractTime);
  const maxVotes = useKairos((s) => s.maxVotes);
  const selectedResourceId = useKairos((s) => s.selectedResourceId);
  const selectedSlotId = useKairos((s) => s.selectedSlotId);
  const pulsedSlotId = useKairos((s) => s.pulsedSlotId);
  const setSelectedResourceId = useKairos((s) => s.setSelectedResourceId);
  const setSelectedSlotId = useKairos((s) => s.setSelectedSlotId);

  const activeResource = useMemo(
    () =>
      resources.find((r) => r.id.toString() === selectedResourceId) ??
      resources[0] ??
      null,
    [resources, selectedResourceId],
  );

  const selectedSlot = useMemo(
    () => slots.find((s) => s.id.toString() === selectedSlotId) ?? null,
    [slots, selectedSlotId],
  );

  const selectedSlotResource = useMemo(() => {
    if (!selectedSlot) return null;
    return resources.find((r) => r.id === selectedSlot.resourceId) ?? null;
  }, [selectedSlot, resources]);

  const activeCommons = activeResource
    ? (commonsByResource[activeResource.id.toString()] ?? 0n)
    : 0n;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 space-y-5">
      {/* Resource Selector & Contract Clock Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface/80 p-4">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Resources">
          {resources.map((res) => {
            const rid = res.id.toString();
            const isActive = activeResource?.id === res.id;
            return (
              <button
                key={rid}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setSelectedResourceId(rid);
                  setSelectedSlotId(null);
                }}
                className={`rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors ${
                  isActive
                    ? 'border-amber bg-amber/15 text-amber'
                    : 'border-line bg-ink/70 text-muted hover:text-bone'
                }`}
              >
                {res.name}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          {activeResource && (
            <>
              <span className="font-mono text-muted">
                Steward: <span className="text-bone">{shortAddress(activeResource.steward)}</span>
              </span>
              <span className="font-mono text-muted">
                Commons: <span className="text-amber">{formatEth(activeCommons, 4)} ETH</span>
              </span>
            </>
          )}
          <span className="rounded-lg border border-line bg-ink px-2.5 py-1 font-mono text-bone">
            Clock: {formatUnixDateTime(contractTime)}
          </span>
        </div>
      </div>

      {/* State Legend (Icon + Text, never color alone) */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="text-muted mr-1">States:</span>
        {LEGEND_STATES.map((st) => {
          const m = SLOT_STATE_META[st];
          return (
            <span
              key={st}
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 ${m.badgeClass}`}
            >
              <SlotStateIcon state={st} className="h-3 w-3" />
              {m.label}
            </span>
          );
        })}
        <span className="ml-auto hidden md:inline text-muted">
          Hover grid for Time Lens · Arrow keys navigate cells
        </span>
      </div>

      <SlotBoard
        resource={activeResource}
        slots={slots}
        positions={positions}
        contractTime={contractTime}
        maxVotes={maxVotes}
        loading={loading}
        selectedSlotId={selectedSlotId}
        pulsedSlotId={pulsedSlotId}
        onSelectSlot={(sid) => setSelectedSlotId(sid)}
      />

      <BidDrawer
        slot={selectedSlot}
        resource={selectedSlotResource}
        position={selectedSlot ? positions[selectedSlot.id.toString()] : undefined}
        onClose={() => setSelectedSlotId(null)}
      />
    </div>
  );
}
