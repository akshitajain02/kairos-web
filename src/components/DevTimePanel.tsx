import { useMemo } from 'react';
import { SlotState } from '../lib/costs';
import { formatUnixDateTime } from '../lib/time';
import { useKairos } from '../state/useKairos';
import { ClockDialIcon } from './Icons';
import { TxButton } from './TxButton';

export function DevTimePanel() {
  const demoMode = useKairos((s) => s.demoMode);
  const demoOffset = useKairos((s) => s.demoOffset);
  const contractTime = useKairos((s) => s.contractTime);
  const ownerAddress = useKairos((s) => s.ownerAddress);
  const address = useKairos((s) => s.address);
  const slots = useKairos((s) => s.slots);
  const runTx = useKairos((s) => s.runTx);

  const isOwner = address.toLowerCase() === ownerAddress.toLowerCase();

  const nextDeadlineDelta = useMemo(() => {
    const upcoming = slots
      .filter((s) => s.state === SlotState.Bidding && Number(s.biddingEnd) > contractTime)
      .map((s) => Number(s.biddingEnd) - contractTime)
      .sort((a, b) => a - b);
    return upcoming[0] ?? null;
  }, [slots, contractTime]);

  if (!demoMode) return null;

  const ownerTooltip = isOwner ? null : 'Only the contract owner account can advance demo time';

  const applyOffsetDelta = async (key: string, label: string, deltaSeconds: bigint) => {
    await runTx(key, label, (c, cb) => c.setDemoOffset(demoOffset + deltaSeconds, cb));
  };

  return (
    <section
      aria-label="Developer time controls"
      className="rounded-2xl border border-amber/40 bg-surface p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClockDialIcon className="h-5 w-5 text-amber" />
          <h2 className="font-display text-lg font-semibold text-bone">DEV TIME</h2>
          <span className="rounded border border-amber/40 bg-amber/10 px-2 py-0.5 font-mono text-[11px] text-amber">
            demoMode() = true
          </span>
        </div>
        <span className="font-mono text-xs text-muted">
          Offset: +{demoOffset.toString()}s
        </span>
      </div>

      <div className="rounded-xl border border-line bg-ink/80 px-4 py-3">
        <p className="text-xs text-muted">Contract currentTime()</p>
        <p className="mt-0.5 font-mono text-base font-semibold text-bone">
          {formatUnixDateTime(contractTime)}{' '}
          <span className="ml-2 text-xs font-normal text-muted">({contractTime})</span>
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <TxButton
          txKey="dev-time-hour"
          variant="secondary"
          disabledReason={ownerTooltip}
          onClick={() => applyOffsetDelta('dev-time-hour', 'Advance +1 hour', 3600n)}
        >
          +1 hour
        </TxButton>

        <TxButton
          txKey="dev-time-day"
          variant="secondary"
          disabledReason={ownerTooltip}
          onClick={() => applyOffsetDelta('dev-time-day', 'Advance +1 day', 86400n)}
        >
          +1 day
        </TxButton>

        <TxButton
          txKey="dev-time-next"
          variant="primary"
          disabledReason={
            ownerTooltip ??
            (nextDeadlineDelta === null ? 'No upcoming open bidding deadlines' : null)
          }
          onClick={() => {
            if (nextDeadlineDelta !== null) {
              return applyOffsetDelta(
                'dev-time-next',
                'Jump to next deadline',
                BigInt(nextDeadlineDelta + 5),
              );
            }
          }}
        >
          Jump to next deadline
        </TxButton>
      </div>
    </section>
  );
}
