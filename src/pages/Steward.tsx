import { useEffect, useMemo, useState } from 'react';
import { DevTimePanel } from '../components/DevTimePanel';
import { TxButton } from '../components/TxButton';
import { dateTimeLocalToUnix, unixToDateTimeLocal } from '../lib/time';
import { useKairos } from '../state/useKairos';

export default function Steward() {
  const address = useKairos((s) => s.address);
  const ownerAddress = useKairos((s) => s.ownerAddress);
  const resources = useKairos((s) => s.resources);
  const contractTime = useKairos((s) => s.contractTime);
  const demoMode = useKairos((s) => s.demoMode);
  const runTx = useKairos((s) => s.runTx);

  const isOwner = address.toLowerCase() === ownerAddress.toLowerCase();
  const myResources = useMemo(
    () => resources.filter((r) => r.steward.toLowerCase() === address.toLowerCase()),
    [resources, address],
  );
  const isStewardOrOwner = isOwner || myResources.length > 0;

  // Create resource state
  const [resName, setResName] = useState('');
  const [slotSeconds, setSlotSeconds] = useState('3600');

  // Open slot state
  const [slotResourceId, setSlotResourceId] = useState('');
  const [startLocal, setStartLocal] = useState(() => unixToDateTimeLocal(contractTime + 10800));
  const [biddingEndLocal, setBiddingEndLocal] = useState(() =>
    unixToDateTimeLocal(contractTime + 7200),
  );

  useEffect(() => {
    if (!slotResourceId && myResources.length > 0) {
      setSlotResourceId(myResources[0]!.id.toString());
    }
  }, [myResources, slotResourceId]);

  if (!isStewardOrOwner) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="rounded-2xl border border-line bg-surface p-8 text-center space-y-2">
          <h1 className="font-display text-2xl font-semibold text-bone">
            Steward Console Restricted
          </h1>
          <p className="text-sm text-muted">
            This console is visible only to a resource steward or the contract owner. Switch to{' '}
            <span className="font-mono text-amber">Steward (Asha)</span> in the wallet menu to
            create resources, open slots, or advance demo time.
          </p>
        </div>
      </div>
    );
  }

  const startUnix = dateTimeLocalToUnix(startLocal);
  const biddingEndUnix = dateTimeLocalToUnix(biddingEndLocal);

  const createDisabledReason =
    resName.trim().length === 0
      ? 'Enter a resource name'
      : Number(slotSeconds) <= 0
        ? 'Slot duration must be > 0'
        : null;

  const openSlotDisabledReason =
    myResources.length === 0
      ? 'Create a resource first'
      : !slotResourceId
        ? 'Select a resource'
        : startUnix <= 0 || biddingEndUnix <= 0
          ? 'Choose valid start and bidding-end dates'
          : biddingEndUnix >= startUnix
            ? 'Bidding deadline must be before slot start'
            : null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 space-y-8">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-amber">
          Workshop Administration
        </p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-bone">
          Steward Console
        </h1>
        <p className="mt-1 text-sm text-muted">
          Register shared equipment, open time slots for bidding, and control demo clock offset.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Create Resource */}
        <section className="rounded-2xl border border-line bg-surface p-5 space-y-4">
          <h2 className="font-display text-xl font-semibold text-bone">
            Create Resource
          </h2>
          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="res-name" className="block text-muted mb-1">
                Resource Name
              </label>
              <input
                id="res-name"
                type="text"
                placeholder="e.g. Formlabs SLA Resin Printer"
                value={resName}
                onChange={(e) => setResName(e.target.value)}
                className="w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm text-bone placeholder:text-muted/60"
              />
            </div>

            <div>
              <label htmlFor="res-dur" className="block text-muted mb-1">
                Slot Duration
              </label>
              <select
                id="res-dur"
                value={slotSeconds}
                onChange={(e) => setSlotSeconds(e.target.value)}
                className="w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm text-bone"
              >
                <option value="1800">30 minutes (1800s)</option>
                <option value="3600">1 hour (3600s)</option>
                <option value="7200">2 hours (7200s)</option>
                <option value="14400">4 hours (14400s)</option>
              </select>
            </div>

            <TxButton
              txKey="steward-create-res"
              variant="primary"
              disabledReason={createDisabledReason}
              onClick={async () => {
                const ok = await runTx(
                  'steward-create-res',
                  `Create resource "${resName.trim()}"`,
                  (c, cb) => c.createResource(resName.trim(), Number(slotSeconds), cb),
                );
                if (ok) setResName('');
              }}
            >
              Create Resource
            </TxButton>
          </div>
        </section>

        {/* Open Slot */}
        <section className="rounded-2xl border border-line bg-surface p-5 space-y-4">
          <h2 className="font-display text-xl font-semibold text-bone">
            Open Slot
          </h2>
          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="slot-res" className="block text-muted mb-1">
                Resource (stewarded by you)
              </label>
              <select
                id="slot-res"
                value={slotResourceId}
                onChange={(e) => setSlotResourceId(e.target.value)}
                className="w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm text-bone"
              >
                {myResources.map((r) => (
                  <option key={r.id.toString()} value={r.id.toString()}>
                    #{r.id.toString()} {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="slot-bidding-end" className="block text-muted mb-1">
                Bidding Deadline (unix: {biddingEndUnix})
              </label>
              <input
                id="slot-bidding-end"
                type="datetime-local"
                value={biddingEndLocal}
                onChange={(e) => setBiddingEndLocal(e.target.value)}
                className="w-full rounded-lg border border-line bg-ink px-3 py-2 font-mono text-xs text-bone"
              />
            </div>

            <div>
              <label htmlFor="slot-start" className="block text-muted mb-1">
                Slot Start Time (unix: {startUnix})
              </label>
              <input
                id="slot-start"
                type="datetime-local"
                value={startLocal}
                onChange={(e) => setStartLocal(e.target.value)}
                className="w-full rounded-lg border border-line bg-ink px-3 py-2 font-mono text-xs text-bone"
              />
            </div>

            <TxButton
              txKey="steward-open-slot"
              variant="primary"
              disabledReason={openSlotDisabledReason}
              onClick={async () => {
                await runTx(
                  'steward-open-slot',
                  `Open slot on Resource #${slotResourceId}`,
                  (c, cb) =>
                    c.openSlot(
                      BigInt(slotResourceId),
                      BigInt(startUnix),
                      BigInt(biddingEndUnix),
                      cb,
                    ),
                );
              }}
            >
              Open Slot
            </TxButton>
          </div>
        </section>
      </div>

      {/* DEV TIME Panel (only if demoMode() is true) */}
      {demoMode && <DevTimePanel />}
    </div>
  );
}
