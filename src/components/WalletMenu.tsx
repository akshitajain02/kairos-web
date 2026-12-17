import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { isDeploymentValid } from '../lib/deployment';
import { formatEth, shortAddress } from '../lib/format';
import { useReducedMotion } from '../lib/usePreferences';
import { DEV_ACCOUNTS } from '../lib/wallet';
import { useKairos } from '../state/useKairos';
import { ChevronIcon, GearIcon } from './Icons';

export function WalletMenu() {
  const mode = useKairos((s) => s.mode);
  const deployment = useKairos((s) => s.deployment);
  const walletKind = useKairos((s) => s.walletKind);
  const devAccountIndex = useKairos((s) => s.devAccountIndex);
  const address = useKairos((s) => s.address);
  const balance = useKairos((s) => s.balance);
  const networkName = useKairos((s) => s.networkName);
  const ownerAddress = useKairos((s) => s.ownerAddress);
  const resources = useKairos((s) => s.resources);
  const selectDevAccount = useKairos((s) => s.selectDevAccount);
  const connectMetaMaskWallet = useKairos((s) => s.connectMetaMaskWallet);
  const switchMode = useKairos((s) => s.switchMode);
  const reduced = useReducedMotion();

  const [walletOpen, setWalletOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const isOwner = address.toLowerCase() === ownerAddress.toLowerCase();
  const isSteward = resources.some(
    (r) => r.steward.toLowerCase() === address.toLowerCase(),
  );
  const roleLabel = isOwner ? 'Owner · Steward' : isSteward ? 'Steward' : 'Member';
  const roleBadgeClass = isOwner
    ? 'border-amber/50 bg-amber/15 text-amber'
    : isSteward
      ? 'border-teal/50 bg-teal/15 text-teal'
      : 'border-line bg-ink/80 text-muted';

  useEffect(() => {
    setPulseKey((k) => k + 1);
  }, [address, walletKind]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setWalletOpen(false);
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setWalletOpen(false);
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const validDeployment = isDeploymentValid(deployment);

  return (
    <div ref={containerRef} className="relative flex flex-wrap items-center gap-2">
      {/* Persistent DEMO DATA badge in Mock mode */}
      {mode === 'mock' && (
        <span
          className="inline-flex items-center gap-1.5 rounded-full border border-amber/60 bg-amber/15 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-amber"
          title="Running local in-memory simulation"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-amber" aria-hidden="true" />
          DEMO DATA (mock)
        </span>
      )}

      {/* Network pill */}
      <span className="hidden md:inline-flex items-center rounded-lg border border-line bg-ink/70 px-2.5 py-1.5 font-mono text-xs text-muted">
        {networkName}
      </span>

      {/* ETH balance chip (target for refund settlement animation) */}
      <span
        id="header-balance-chip"
        className="inline-flex items-center rounded-lg border border-line bg-ink px-2.5 py-1.5 font-mono text-xs text-bone"
        title="Connected account balance"
      >
        {formatEth(balance, 4)} <span className="ml-1 text-muted">ETH</span>
      </span>

      {/* Role badge */}
      <span
        className={`hidden sm:inline-flex items-center rounded-lg border px-2 py-1 text-[11px] font-medium ${roleBadgeClass}`}
      >
        {roleLabel}
      </span>

      {/* Wallet chip with shared layout morph & pulse ring */}
      <div className="relative">
        <motion.button
          key={pulseKey}
          layoutId={reduced ? undefined : 'wallet-chip'}
          type="button"
          onClick={() => {
            setWalletOpen((o) => !o);
            setSettingsOpen(false);
          }}
          aria-expanded={walletOpen}
          aria-haspopup="menu"
          className={`relative inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-bone hover:border-amber/60 transition-colors ${
            !reduced && pulseKey > 1 ? 'kairos-amber-pulse' : ''
          }`}
        >
          <span className="font-mono">{shortAddress(address)}</span>
          <ChevronIcon className={`h-3.5 w-3.5 text-muted transition-transform ${walletOpen ? 'rotate-180' : ''}`} />
        </motion.button>

        {walletOpen && (
          <div
            role="menu"
            aria-label="Wallet selector"
            className="absolute right-0 mt-2 w-72 rounded-xl border border-line bg-surface p-3 shadow-2xl z-40"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Dev Wallet
              </span>
              <span className="rounded border border-amber/40 bg-amber/10 px-1.5 py-0.5 font-mono text-[10px] text-amber">
                DEV ONLY: public test keys
              </span>
            </div>

            <div className="space-y-1">
              {DEV_ACCOUNTS.map((acc) => {
                const selected = walletKind === 'dev' && devAccountIndex === acc.index;
                return (
                  <button
                    key={acc.address}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    onClick={() => {
                      void selectDevAccount(acc.index);
                      setWalletOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                      selected
                        ? 'border-amber/60 bg-amber/10 text-bone'
                        : 'border-transparent hover:bg-line/30 text-muted hover:text-bone'
                    }`}
                  >
                    <div>
                      <p className="font-medium text-bone">{acc.label}</p>
                      <p className="font-mono text-[11px] text-muted">{shortAddress(acc.address)}</p>
                    </div>
                    {selected && <span className="text-[11px] font-medium text-amber">Active</span>}
                  </button>
                );
              })}
            </div>

            <div className="my-2.5 border-t border-line" />

            <button
              type="button"
              onClick={() => {
                void connectMetaMaskWallet();
                setWalletOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                walletKind === 'metamask'
                  ? 'border-teal/60 bg-teal/10 text-bone'
                  : 'border-line bg-ink/70 text-bone hover:border-amber/50'
              }`}
            >
              <span>Connect MetaMask (Browser)</span>
              <span className="font-mono text-[10px] text-muted">
                {mode === 'mock' ? 'Chain only' : 'EIP-1193'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Settings popover for Mock / Chain mode switch */}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setSettingsOpen((o) => !o);
            setWalletOpen(false);
          }}
          aria-expanded={settingsOpen}
          aria-label="Client mode settings"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:border-amber/50 hover:text-bone transition-colors"
        >
          <GearIcon className="h-4 w-4" />
        </button>

        {settingsOpen && (
          <div
            role="dialog"
            aria-label="Connection settings"
            className="absolute right-0 mt-2 w-72 rounded-xl border border-line bg-surface p-3.5 shadow-2xl z-40"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Client Mode
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  void switchMode('mock');
                  setSettingsOpen(false);
                }}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  mode === 'mock'
                    ? 'border-amber bg-amber/15 text-amber'
                    : 'border-line bg-ink text-muted hover:text-bone'
                }`}
              >
                Mock Simulation
              </button>
              <button
                type="button"
                onClick={() => {
                  void switchMode('chain');
                  setSettingsOpen(false);
                }}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  mode === 'chain'
                    ? 'border-teal bg-teal/15 text-teal'
                    : 'border-line bg-ink text-muted hover:text-bone'
                }`}
              >
                Hardhat Chain
              </button>
            </div>

            <div className="mt-3 rounded-lg border border-line bg-ink/80 p-2.5 text-[11px] text-muted space-y-1">
              <div className="flex justify-between">
                <span>Chain ID:</span>
                <span className="font-mono text-bone">{deployment.chainId}</span>
              </div>
              <div className="flex justify-between">
                <span>RPC:</span>
                <span className="font-mono text-bone">{deployment.rpcUrl}</span>
              </div>
              <div className="flex justify-between">
                <span>Contract:</span>
                <span className="font-mono text-bone">
                  {validDeployment ? shortAddress(deployment.address) : 'Not deployed'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
