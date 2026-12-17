import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { useKairos } from '../state/useKairos';
import { ClockDialIcon } from './Icons';
import { SettlementCoinFx } from './SettlementCoinFx';
import { TxToast } from './TxToast';
import { WalletMenu } from './WalletMenu';

export function AppShell({ children }: { children: ReactNode }) {
  const address = useKairos((s) => s.address);
  const ownerAddress = useKairos((s) => s.ownerAddress);
  const resources = useKairos((s) => s.resources);

  const isStewardOrOwner =
    address.toLowerCase() === ownerAddress.toLowerCase() ||
    resources.some((r) => r.steward.toLowerCase() === address.toLowerCase());

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
      isActive
        ? 'bg-amber/15 text-amber border border-amber/40'
        : 'text-muted hover:text-bone hover:bg-line/30 border border-transparent'
    }`;

  return (
    <div className="min-h-screen flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-amber focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-6">
            <NavLink
              to="/"
              className="flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-bone hover:text-amber transition-colors"
            >
              <ClockDialIcon className="h-5 w-5 text-amber" />
              <span>Kairos</span>
            </NavLink>

            <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-1">
              <NavLink to="/resources" className={navLinkClass}>
                Resources
              </NavLink>
              <NavLink to="/board" className={navLinkClass}>
                Board
              </NavLink>
              <NavLink to="/activity" className={navLinkClass}>
                My Activity
              </NavLink>
              <NavLink
                id="nav-commons-indicator"
                to="/commons"
                className={navLinkClass}
              >
                Commons
              </NavLink>
              {isStewardOrOwner && (
                <NavLink to="/steward" className={navLinkClass}>
                  Steward
                </NavLink>
              )}
            </nav>
          </div>

          <WalletMenu />
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      <SettlementCoinFx />
      <TxToast />
    </div>
  );
}
