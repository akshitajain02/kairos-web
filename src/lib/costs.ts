export const UNIT = 1_000_000_000_000_000n; // 0.001 ETH in wei
export const MAX_VOTES = 20;
export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

export enum SlotState {
  Bidding = 0,
  Awarded = 1,
  Attended = 2,
  Forfeited = 3,
  NoBids = 4,
}

/**
 * Pure quadratic cost calculation mirroring contract costOf(votes):
 * cost = votes * votes * UNIT.
 */
export function costOf(votes: number, unit: bigint = UNIT): bigint {
  if (!Number.isInteger(votes) || votes < 0) {
    throw new RangeError(`Votes must be a non-negative integer, got ${votes}`);
  }
  if (votes > MAX_VOTES) {
    throw new RangeError(`Maximum ${MAX_VOTES} votes per slot`);
  }
  const v = BigInt(votes);
  return v * v * unit;
}

/**
 * Incremental ETH (in wei) required when raising a bid from oldVotes to newVotes.
 */
export function bidDelta(newVotes: number, oldVotes: number, unit: bigint = UNIT): bigint {
  if (newVotes <= oldVotes) {
    throw new RangeError('New votes must be strictly greater than existing votes');
  }
  return costOf(newVotes, unit) - costOf(oldVotes, unit);
}

/**
 * Convert wei to quadratic units (rounded down, 1 unit = UNIT wei).
 */
export function weiToUnits(wei: bigint, unit: bigint = UNIT): number {
  if (unit <= 0n) return 0;
  return Number(wei / unit);
}

export interface TopSecondState {
  topBidder: string;
  secondBidder: string;
  topVotes: number;
  secondVotes: number;
}

export interface TopSecondUpdate extends TopSecondState {
  newTop: boolean;
}

function sameAddress(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/**
 * Deterministic top/second bidder tracking with ties going to the earlier bidder.
 */
export function applyBidToRanking(
  current: TopSecondState,
  bidder: string,
  votes: number,
): TopSecondUpdate {
  const { topBidder, secondBidder, topVotes, secondVotes } = current;

  if (sameAddress(bidder, topBidder)) {
    return {
      topBidder,
      secondBidder,
      topVotes: votes,
      secondVotes,
      newTop: true,
    };
  }

  // Strictly greater than topVotes is required to overtake (ties stay with earlier bidder)
  if (votes > topVotes) {
    return {
      topBidder: bidder,
      secondBidder: topBidder,
      topVotes: votes,
      secondVotes: topVotes,
      newTop: true,
    };
  }

  // Bidder did not overtake top; check second place
  if (sameAddress(bidder, secondBidder)) {
    return {
      topBidder,
      secondBidder,
      topVotes,
      secondVotes: votes,
      newTop: false,
    };
  }

  // Strictly greater than secondVotes is required to take second (ties stay with earlier bidder)
  if (votes > secondVotes) {
    return {
      topBidder,
      secondBidder: bidder,
      topVotes,
      secondVotes: votes,
      newTop: false,
    };
  }

  return {
    topBidder,
    secondBidder,
    topVotes,
    secondVotes,
    newTop: false,
  };
}

/**
 * Second-price settlement: if no bids, state -> NoBids (price 0);
 * otherwise winner pays costOf(secondVotes) and state -> Awarded.
 */
export function computeSettlement(
  topBidder: string,
  secondVotes: number,
  unit: bigint = UNIT,
): { state: SlotState.Awarded | SlotState.NoBids; winner: string; price: bigint } {
  if (!topBidder || sameAddress(topBidder, ZERO_ADDRESS)) {
    return { state: SlotState.NoBids, winner: ZERO_ADDRESS, price: 0n };
  }
  return {
    state: SlotState.Awarded,
    winner: topBidder,
    price: costOf(secondVotes, unit),
  };
}

/**
 * Compute refundable wei for a user given slot state, winner, price, and their currently locked wei.
 * - Bidding / NoBids: 0 (no bids locked when NoBids; locked during Bidding)
 * - Awarded: winner has 0 until checkIn; losers can claim full locked amount
 * - Attended: winner can claim locked - price (clamped >= 0); losers can claim full locked amount
 * - Forfeited: winner forfeits all (0 refundable); losers can claim full locked amount
 */
export function computeRefundable(params: {
  state: SlotState;
  topBidder: string;
  price: bigint;
  locked: bigint;
  user: string;
}): bigint {
  const { state, topBidder, price, locked, user } = params;
  if (locked <= 0n) return 0n;

  const isWinner = sameAddress(user, topBidder) && !sameAddress(topBidder, ZERO_ADDRESS);

  switch (state) {
    case SlotState.Bidding:
      return 0n;
    case SlotState.NoBids:
      return locked;
    case SlotState.Awarded:
      return isWinner ? 0n : locked;
    case SlotState.Attended:
      if (isWinner) {
        return locked > price ? locked - price : 0n;
      }
      return locked;
    case SlotState.Forfeited:
      return isWinner ? 0n : locked;
    default:
      return 0n;
  }
}
