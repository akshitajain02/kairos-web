import { Interface } from 'ethers';

export type KairosErrorName =
  | 'NotSteward'
  | 'NotOwner'
  | 'BiddingClosed'
  | 'BiddingNotEnded'
  | 'WrongValue'
  | 'VotesTooHigh'
  | 'VotesNotHigher'
  | 'WrongState'
  | 'NothingToClaim'
  | 'TooEarly'
  | 'DemoModeOff';

export const CUSTOM_ERROR_MESSAGES: Record<KairosErrorName, string> = {
  NotSteward: 'Only the resource steward can do this',
  NotOwner: 'Only the contract owner can do this',
  BiddingClosed: 'Bidding for this slot has closed',
  BiddingNotEnded: 'Bidding is still open',
  WrongValue: 'Payment amount does not match the bid cost',
  VotesTooHigh: 'Maximum 20 votes per slot',
  VotesNotHigher: 'You can only raise your bid',
  WrongState: 'This slot is not in the right state for that action',
  NothingToClaim: 'Nothing to claim',
  TooEarly: 'Too early for that action',
  DemoModeOff: 'Demo time controls are disabled on this contract',
};

export class KairosContractError extends Error {
  readonly codeName: KairosErrorName;

  constructor(codeName: KairosErrorName) {
    super(CUSTOM_ERROR_MESSAGES[codeName]);
    this.name = 'KairosContractError';
    this.codeName = codeName;
  }
}

function extractRevertData(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const obj = err as Record<string, unknown>;

  if (typeof obj.data === 'string' && obj.data.startsWith('0x') && obj.data.length >= 10) {
    return obj.data;
  }

  const info = obj.info as Record<string, unknown> | undefined;
  const infoErr = info?.error as Record<string, unknown> | undefined;
  if (typeof infoErr?.data === 'string' && infoErr.data.startsWith('0x') && infoErr.data.length >= 10) {
    return infoErr.data;
  }

  const nestedErr = obj.error as Record<string, unknown> | undefined;
  if (typeof nestedErr?.data === 'string' && nestedErr.data.startsWith('0x') && nestedErr.data.length >= 10) {
    return nestedErr.data;
  }

  return null;
}

export function mapKnownErrorName(name: string | undefined | null): string | null {
  if (!name) return null;
  if (name in CUSTOM_ERROR_MESSAGES) {
    return CUSTOM_ERROR_MESSAGES[name as KairosErrorName];
  }
  return null;
}

/**
 * Decode contract custom errors via ethers Interface.parseError first,
 * then friendly wallet/provider messages, falling back to the raw reason.
 */
export function decodeContractError(err: unknown, iface?: Interface | null): string {
  if (err instanceof KairosContractError) {
    return CUSTOM_ERROR_MESSAGES[err.codeName];
  }

  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;

    // Check ethers v6 parsed revert name if already present
    const revert = obj.revert as { name?: string; args?: unknown[] } | undefined;
    if (revert?.name) {
      const mapped = mapKnownErrorName(revert.name);
      if (mapped) return mapped;
      return revert.name;
    }

    // Parse raw revert hex data using the contract ABI Interface
    const data = extractRevertData(err);
    if (data && iface) {
      try {
        const parsed = iface.parseError(data);
        if (parsed) {
          const mapped = mapKnownErrorName(parsed.name);
          if (mapped) return mapped;
          return parsed.name;
        }
      } catch {
        // Fall through to other decoders
      }
    }

    if (obj.code === 'ACTION_REJECTED') {
      return 'Transaction was rejected in your wallet';
    }
    if (obj.code === 'INSUFFICIENT_FUNDS') {
      return 'Insufficient ETH balance to cover the bid cost and gas';
    }
    if (obj.code === 'NETWORK_ERROR') {
      return 'Cannot reach the RPC node. Check that Hardhat is running.';
    }

    // Check if any known custom error name appears in reason/shortMessage
    const candidates = [obj.reason, obj.shortMessage, obj.message].filter(
      (v): v is string => typeof v === 'string' && v.length > 0,
    );

    for (const text of candidates) {
      for (const key of Object.keys(CUSTOM_ERROR_MESSAGES) as KairosErrorName[]) {
        if (text.includes(key)) {
          return CUSTOM_ERROR_MESSAGES[key];
        }
      }
    }

    if (typeof obj.reason === 'string' && obj.reason.trim().length > 0) {
      return obj.reason;
    }
    if (typeof obj.shortMessage === 'string' && obj.shortMessage.trim().length > 0) {
      return obj.shortMessage;
    }
    if (typeof obj.message === 'string' && obj.message.trim().length > 0) {
      return obj.message;
    }
  }

  if (typeof err === 'string' && err.trim().length > 0) {
    return err;
  }

  return 'Transaction failed';
}
