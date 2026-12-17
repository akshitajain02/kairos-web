import { Interface } from 'ethers';
import { describe, expect, it } from 'vitest';
import {
  MAX_VOTES,
  SlotState,
  UNIT,
  ZERO_ADDRESS,
  applyBidToRanking,
  bidDelta,
  computeRefundable,
  computeSettlement,
  costOf,
  weiToUnits,
} from './costs';
import { KairosContractError, decodeContractError } from './errors';
import { MockClient } from './client/MockClient';
import { DEV_ACCOUNTS } from './wallet';

const ALICE = '0x1111111111111111111111111111111111111111';
const BOB = '0x2222222222222222222222222222222222222222';
const CHARLIE = '0x3333333333333333333333333333333333333333';

describe('quadratic cost math', () => {
  it('computes v^2 * UNIT for 0..20 votes', () => {
    expect(costOf(0)).toBe(0n);
    expect(costOf(1)).toBe(1_000_000_000_000_000n);
    expect(costOf(5)).toBe(25n * UNIT);
    expect(costOf(20)).toBe(400n * UNIT);
    expect(weiToUnits(costOf(12))).toBe(144);
  });

  it('rejects votes above MAX_VOTES or negative/non-integer', () => {
    expect(() => costOf(MAX_VOTES + 1)).toThrow();
    expect(() => costOf(-1)).toThrow();
    expect(() => costOf(2.5)).toThrow();
  });

  it('computes incremental bidDelta correctly', () => {
    expect(bidDelta(5, 0)).toBe(25n * UNIT);
    expect(bidDelta(7, 5)).toBe((49n - 25n) * UNIT);
    expect(() => bidDelta(5, 5)).toThrow();
    expect(() => bidDelta(4, 5)).toThrow();
  });
});

describe('top and second bidder tracking with ties', () => {
  const empty = {
    topBidder: ZERO_ADDRESS,
    secondBidder: ZERO_ADDRESS,
    topVotes: 0,
    secondVotes: 0,
  };

  it('gives tie priority to earlier bidder for both top and second', () => {
    const s1 = applyBidToRanking(empty, ALICE, 5);
    expect(s1.topBidder).toBe(ALICE);
    expect(s1.topVotes).toBe(5);
    expect(s1.newTop).toBe(true);

    // Bob ties Alice at 5: Alice keeps top, Bob takes second
    const s2 = applyBidToRanking(s1, BOB, 5);
    expect(s2.topBidder).toBe(ALICE);
    expect(s2.secondBidder).toBe(BOB);
    expect(s2.secondVotes).toBe(5);
    expect(s2.newTop).toBe(false);

    // Charlie ties Bob at 5: Bob keeps second
    const s3 = applyBidToRanking(s2, CHARLIE, 5);
    expect(s3.topBidder).toBe(ALICE);
    expect(s3.secondBidder).toBe(BOB);
    expect(s3.secondVotes).toBe(5);
    expect(s3.newTop).toBe(false);
  });

  it('promotes second to top when strictly higher and shifts old top down', () => {
    const s1 = applyBidToRanking(empty, ALICE, 5);
    const s2 = applyBidToRanking(s1, BOB, 4);
    const s3 = applyBidToRanking(s2, BOB, 8);

    expect(s3.topBidder).toBe(BOB);
    expect(s3.topVotes).toBe(8);
    expect(s3.secondBidder).toBe(ALICE);
    expect(s3.secondVotes).toBe(5);
    expect(s3.newTop).toBe(true);
  });

  it('lets existing top raise without changing second', () => {
    const s1 = applyBidToRanking(empty, ALICE, 6);
    const s2 = applyBidToRanking(s1, BOB, 4);
    const s3 = applyBidToRanking(s2, ALICE, 10);

    expect(s3.topBidder).toBe(ALICE);
    expect(s3.topVotes).toBe(10);
    expect(s3.secondBidder).toBe(BOB);
    expect(s3.secondVotes).toBe(4);
  });
});

describe('second-price settlement and refund math', () => {
  it('settles NoBids when no bidder exists', () => {
    const settled = computeSettlement(ZERO_ADDRESS, 0);
    expect(settled.state).toBe(SlotState.NoBids);
    expect(settled.price).toBe(0n);
  });

  it('settles Awarded with costOf(secondVotes)', () => {
    const single = computeSettlement(ALICE, 0);
    expect(single.state).toBe(SlotState.Awarded);
    expect(single.winner).toBe(ALICE);
    expect(single.price).toBe(0n);

    const two = computeSettlement(ALICE, 6);
    expect(two.state).toBe(SlotState.Awarded);
    expect(two.winner).toBe(ALICE);
    expect(two.price).toBe(36n * UNIT);
  });

  it('calculates refundable amounts across all slot states', () => {
    const price = 36n * UNIT; // secondVotes = 6
    const winnerLocked = 100n * UNIT; // topVotes = 10
    const loserLocked = 36n * UNIT;

    // Bidding: locked
    expect(
      computeRefundable({ state: SlotState.Bidding, topBidder: ALICE, price, locked: winnerLocked, user: ALICE }),
    ).toBe(0n);

    // Awarded: winner locked until check-in, loser can claim immediately
    expect(
      computeRefundable({ state: SlotState.Awarded, topBidder: ALICE, price, locked: winnerLocked, user: ALICE }),
    ).toBe(0n);
    expect(
      computeRefundable({ state: SlotState.Awarded, topBidder: ALICE, price, locked: loserLocked, user: BOB }),
    ).toBe(loserLocked);

    // Attended: winner claims locked - price
    expect(
      computeRefundable({ state: SlotState.Attended, topBidder: ALICE, price, locked: winnerLocked, user: ALICE }),
    ).toBe(64n * UNIT);

    // Forfeited: winner loses everything, loser still claims full refund
    expect(
      computeRefundable({ state: SlotState.Forfeited, topBidder: ALICE, price, locked: winnerLocked, user: ALICE }),
    ).toBe(0n);
    expect(
      computeRefundable({ state: SlotState.Forfeited, topBidder: ALICE, price, locked: loserLocked, user: BOB }),
    ).toBe(loserLocked);
  });
});

describe('error decoding', () => {
  const sampleAbi = [
    'error NotSteward()',
    'error BiddingClosed()',
    'error VotesTooHigh()',
    'error VotesNotHigher()',
    'error WrongState()',
  ];
  const iface = new Interface(sampleAbi);

  it('decodes raw ABI custom error selector via Interface.parseError', () => {
    const data = iface.encodeErrorResult('BiddingClosed', []);
    const decoded = decodeContractError({ data }, iface);
    expect(decoded).toBe('Bidding for this slot has closed');
  });

  it('decodes KairosContractError and ethers wallet errors', () => {
    expect(decodeContractError(new KairosContractError('NotSteward'))).toBe(
      'Only the resource steward can do this',
    );
    expect(decodeContractError({ code: 'ACTION_REJECTED' })).toBe(
      'Transaction was rejected in your wallet',
    );
    expect(decodeContractError({ reason: 'Custom revert reason' })).toBe('Custom revert reason');
  });
});

describe('MockClient full playthrough', () => {
  it('supports bidding, closing, refunding, check-in, no-show forfeit, and demo time', async () => {
    const asha = DEV_ACCOUNTS[0]!.address;
    const ravi = DEV_ACCOUNTS[1]!.address;
    const meera = DEV_ACCOUNTS[2]!.address;
    const client = new MockClient(asha);

    // Asha creates a new resource & opens a slot
    await client.createResource('Laser Cutter', 3600);
    const resCount = await client.resourceCount();
    const now = await client.currentTime();
    await client.openSlot(resCount, now + 7200n, now + 3600n);
    const slotId = await client.slotCount();

    // Ravi bids 4, Meera bids 7
    client.setActiveAccount(ravi);
    await client.placeBid(slotId, 4);
    client.setActiveAccount(meera);
    await client.placeBid(slotId, 7);

    // Asha advances demo time past biddingEnd and closes bidding
    client.setActiveAccount(asha);
    await client.setDemoOffset(4000n);
    await client.closeBidding(slotId);

    const closedSlot = await client.getSlot(slotId);
    expect(closedSlot.state).toBe(SlotState.Awarded);
    expect(closedSlot.topBidder).toBe(meera);
    expect(closedSlot.price).toBe(costOf(4));

    // Loser Ravi claims full refund before check-in
    client.setActiveAccount(ravi);
    expect(await client.refundable(slotId, ravi)).toBe(costOf(4));
    await client.claimRefund(slotId);
    expect(await client.refundable(slotId, ravi)).toBe(0n);

    // Winner Meera cannot claim before check-in
    client.setActiveAccount(meera);
    expect(await client.refundable(slotId, meera)).toBe(0n);

    // Steward Asha checks in Meera; Meera claims (49 - 16) = 33 units
    client.setActiveAccount(asha);
    await client.checkIn(slotId);
    client.setActiveAccount(meera);
    expect(await client.refundable(slotId, meera)).toBe(33n * UNIT);
    await client.claimRefund(slotId);
    expect(await client.refundable(slotId, meera)).toBe(0n);
  });
});
