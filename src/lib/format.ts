import { formatEther } from 'ethers';
import { SlotState, UNIT, ZERO_ADDRESS, weiToUnits } from './costs';

export function shortAddress(address: string | undefined | null): string {
  if (!address) return '—';
  if (address.toLowerCase() === ZERO_ADDRESS.toLowerCase()) return 'None';
  if (address.length < 10) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function shortHash(hash: string | undefined | null): string {
  if (!hash) return '—';
  if (hash.length < 14) return hash;
  return `${hash.slice(0, 8)}…${hash.slice(-4)}`;
}

export function formatEth(wei: bigint, decimals = 4): string {
  const raw = formatEther(wei);
  const [intPart, fracPart = ''] = raw.split('.');
  const padded = fracPart.padEnd(decimals, '0').slice(0, decimals);
  return `${intPart}.${padded}`;
}

export function formatUnitsAndEth(wei: bigint, unit: bigint = UNIT): string {
  const units = weiToUnits(wei, unit);
  return `${units} u (${formatEth(wei, 3)} ETH)`;
}

/**
 * Derive a deterministic, readable HSL hue (0..359) from an Ethereum address
 * for Bid Tide liquid color differentiation.
 */
export function hueFromAddress(address: string): number {
  if (!address || address.toLowerCase() === ZERO_ADDRESS.toLowerCase()) {
    return 39; // Amber default
  }
  const clean = address.toLowerCase().replace(/^0x/, '');
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) % 360;
  }
  // Avoid washed-out greens/dark blues by mapping onto rich observatory palette range
  return Math.abs(hash) % 360;
}

export function colorFromAddress(address: string, lightness = 58): string {
  if (!address || address.toLowerCase() === ZERO_ADDRESS.toLowerCase()) {
    return '#F2B84B';
  }
  const hue = hueFromAddress(address);
  return `hsl(${hue}, 76%, ${lightness}%)`;
}

export interface SlotStateMeta {
  label: string;
  shortLabel: string;
  colorClass: string;
  badgeClass: string;
  accentHex: string;
}

export const SLOT_STATE_META: Record<SlotState, SlotStateMeta> = {
  [SlotState.Bidding]: {
    label: 'Bidding Open',
    shortLabel: 'Open',
    colorClass: 'text-amber',
    badgeClass: 'bg-amber/15 text-amber border-amber/40',
    accentHex: '#F2B84B',
  },
  [SlotState.Awarded]: {
    label: 'Awarded',
    shortLabel: 'Awarded',
    colorClass: 'text-violet',
    badgeClass: 'bg-violet/15 text-violet border-violet/40',
    accentHex: '#8B7CFF',
  },
  [SlotState.Attended]: {
    label: 'Attended',
    shortLabel: 'Attended',
    colorClass: 'text-teal',
    badgeClass: 'bg-teal/15 text-teal border-teal/40',
    accentHex: '#3FD0C9',
  },
  [SlotState.Forfeited]: {
    label: 'Forfeited',
    shortLabel: 'Forfeited',
    colorClass: 'text-coral',
    badgeClass: 'bg-coral/15 text-coral border-coral/40',
    accentHex: '#FF6B5E',
  },
  [SlotState.NoBids]: {
    label: 'No Bids',
    shortLabel: 'No Bids',
    colorClass: 'text-muted',
    badgeClass: 'bg-muted/10 text-muted border-line',
    accentHex: '#9AA0B4',
  },
};
