import { isAddress, parseEther } from 'ethers';
import { useEffect, useMemo, useState } from 'react';
import { CommonsVessel } from '../components/CommonsVessel';
import { AlertTriangleIcon, CheckCircleIcon } from '../components/Icons';
import { Skeleton } from '../components/Skeleton';
import { TxButton } from '../components/TxButton';
import { formatEth, shortAddress, shortHash } from '../lib/format';
import { useKairos } from '../state/useKairos';

export default function Commons() {
  const loading = useKairos((s) => s.loading);
  const address = useKairos((s) => s.address);
  const resources = useKairos((s) => s.resources);
  const commonsByResource = useKairos((s) => s.commonsByResource);
  const events = useKairos((s) => s.events);
  const runTx = useKairos((s) => s.runTx);

  const [withdrawResourceId, setWithdrawResourceId] = useState<string>('');
  const [recipient, setRecipient] = useState<string>(address);
  const [amountEth, setAmountEth] = useState<string>('0.01');

  useEffect(() => {
    if (!withdrawResourceId && resources.length > 0) {
      const own = resources.find((r) => r.steward.toLowerCase() === address.toLowerCase());
      setWithdrawResourceId((own ?? resources[0]!).id.toString());
    }
  }, [resources, withdrawResourceId, address]);

  useEffect(() => {
    setRecipient(address);
  }, [address]);

  const maxCommonsWei = useMemo(() => {
    let max = 0n;
    for (const r of resources) {
      const bal = commonsByResource[r.id.toString()] ?? 0n;
      if (bal > max) max = bal;
    }
    return max;
  }, [resources, commonsByResource]);

  const commonsEvents = useMemo(() => {
    return events
      .filter((e) => e.type === 'NoShowForfeited' || e.type === 'CommonsWithdrawn')
      .slice()
      .reverse();
  }, [events]);

  const selectedRes = resources.find((r) => r.id.toString() === withdrawResourceId) ?? null;
  const selectedBalance = selectedRes ? (commonsByResource[selectedRes.id.toString()] ?? 0n) : 0n;
  const isStewardOfSelected =
    selectedRes !== null && selectedRes.steward.toLowerCase() === address.toLowerCase();

  let parsedAmount = 0n;
  let amountError: string | null = null;
  try {
    parsedAmount = parseEther(amountEth || '0');
    if (parsedAmount <= 0n) amountError = 'Enter an amount greater than 0';
    else if (parsedAmount > selectedBalance) amountError = 'Exceeds available commons balance';
  } catch {
    amountError = 'Invalid ETH amount';
  }

  const withdrawDisabledReason = !selectedRes
    ? 'Select a resource'
    : !isStewardOfSelected
      ? 'Only the resource steward can withdraw commons'
      : !isAddress(recipient)
        ? 'Enter a valid recipient address'
        : amountError;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-8">
      <div>
        <p className="font-mono text-xs uppercase tracking-wider text-amber">
          Shared Treasury
        </p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-bone">
          Resource Commons
        </h1>
        <p className="mt-1 text-sm text-muted">
          No-show forfeits collect in each resource&apos;s vessel for maintenance and stewardship.
        </p>
      </div>

      {/* Vessels grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-36 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {resources.map((res) => (
            <CommonsVessel
              key={res.id.toString()}
              resource={res}
              balanceWei={commonsByResource[res.id.toString()] ?? 0n}
              maxBalanceWei={maxCommonsWei}
            />
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Steward-only Withdraw Form */}
        <section className="rounded-2xl border border-line bg-surface p-5 space-y-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-bone">
              Steward Withdrawal
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Only the steward of the selected resource can withdraw its commons balance.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="commons-res" className="block text-muted mb-1">
                Resource
              </label>
              <select
                id="commons-res"
                value={withdrawResourceId}
                onChange={(e) => setWithdrawResourceId(e.target.value)}
                className="w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm text-bone"
              >
                {resources.map((r) => (
                  <option key={r.id.toString()} value={r.id.toString()}>
                    #{r.id.toString()} {r.name} ({formatEth(commonsByResource[r.id.toString()] ?? 0n, 4)} ETH)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="commons-to" className="block text-muted mb-1">
                Recipient Address
              </label>
              <input
                id="commons-to"
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                className="w-full rounded-lg border border-line bg-ink px-3 py-2 font-mono text-xs text-bone"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="commons-amt" className="text-muted">
                  Amount (ETH)
                </label>
                <button
                  type="button"
                  onClick={() => setAmountEth(formatEth(selectedBalance, 4))}
                  className="font-mono text-[11px] text-amber hover:underline"
                >
                  Max: {formatEth(selectedBalance, 4)} ETH
                </button>
              </div>
              <input
                id="commons-amt"
                type="text"
                inputMode="decimal"
                value={amountEth}
                onChange={(e) => setAmountEth(e.target.value)}
                className="w-full rounded-lg border border-line bg-ink px-3 py-2 font-mono text-sm text-bone"
              />
            </div>

            <TxButton
              txKey="commons-withdraw"
              variant="primary"
              disabledReason={withdrawDisabledReason}
              onClick={async () => {
                if (!selectedRes) return;
                await runTx(
                  'commons-withdraw',
                  `Withdraw ${amountEth} ETH from ${selectedRes.name}`,
                  (c, cb) => c.withdrawCommons(selectedRes.id, recipient, parsedAmount, cb),
                );
              }}
            >
              Withdraw Commons
            </TxButton>
          </div>
        </section>

        {/* Forfeit & Withdrawal Event Ledger */}
        <section className="rounded-2xl border border-line bg-surface p-5 space-y-4">
          <h2 className="font-display text-xl font-semibold text-bone">
            Forfeits & Withdrawals
          </h2>
          {commonsEvents.length === 0 ? (
            <p className="text-xs text-muted">No forfeit or withdrawal events recorded yet.</p>
          ) : (
            <ul className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {commonsEvents.map((ev, idx) => {
                if (ev.type === 'NoShowForfeited') {
                  return (
                    <li
                      key={`${ev.txHash}-${idx}`}
                      className="flex items-start justify-between gap-3 rounded-xl border border-line bg-ink/60 p-3 text-xs"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangleIcon className="mt-0.5 h-4 w-4 text-coral shrink-0" />
                        <div>
                          <p className="font-medium text-bone">
                            Slot #{ev.slotId.toString()} No-Show Forfeit
                          </p>
                          <p className="font-mono text-[11px] text-muted">
                            From {shortAddress(ev.winner)} · {shortHash(ev.txHash)}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono font-semibold text-amber">
                        +{formatEth(ev.amount, 4)} ETH
                      </span>
                    </li>
                  );
                }
                if (ev.type === 'CommonsWithdrawn') {
                  const rName =
                    resources.find((r) => r.id === ev.resourceId)?.name ??
                    `Resource #${ev.resourceId.toString()}`;
                  return (
                    <li
                      key={`${ev.txHash}-${idx}`}
                      className="flex items-start justify-between gap-3 rounded-xl border border-line bg-ink/60 p-3 text-xs"
                    >
                      <div className="flex items-start gap-2.5">
                        <CheckCircleIcon className="mt-0.5 h-4 w-4 text-teal shrink-0" />
                        <div>
                          <p className="font-medium text-bone">
                            Withdrawal · {rName}
                          </p>
                          <p className="font-mono text-[11px] text-muted">
                            To {shortAddress(ev.to)} · {shortHash(ev.txHash)}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono font-semibold text-coral">
                        -{formatEth(ev.amount, 4)} ETH
                      </span>
                    </li>
                  );
                }
                return null;
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
