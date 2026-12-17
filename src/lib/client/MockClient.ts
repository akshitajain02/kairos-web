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
} from '../costs';
import { KairosContractError, decodeContractError } from '../errors';
import { DEV_ACCOUNTS } from '../wallet';
import type {
  KairosClient,
  KairosEvent,
  Resource,
  Slot,
  TxReceiptInfo,
  WriteCallbacks,
} from './KairosClient';

function keyAddr(addr: string): string {
  return addr.toLowerCase();
}

function fakeTxHash(blockNumber: number, seq: number): string {
  const hex = `${blockNumber.toString(16).padStart(8, '0')}${seq.toString(16).padStart(8, '0')}`;
  return `0x${hex.padEnd(64, 'a')}`;
}

export class MockClient implements KairosClient {
  readonly mode = 'mock' as const;

  private readonly _owner: string;
  private activeAccount: string;
  private _demoMode = true;
  private _demoOffset = 0n;
  private blockNumber = 12;
  private txSeq = 1;

  private resources = new Map<bigint, Resource>();
  private slots = new Map<bigint, Slot>();
  private nextResourceId = 1n;
  private nextSlotId = 1n;

  // slotId -> (lowercase address -> votes / locked wei)
  private votesMap = new Map<bigint, Map<string, number>>();
  private lockedMap = new Map<bigint, Map<string, bigint>>();
  private commonsMap = new Map<bigint, bigint>();
  private balances = new Map<string, bigint>();
  private events: KairosEvent[] = [];

  private subscribers = new Set<(events: KairosEvent[]) => void>();

  constructor(initialAccount?: string) {
    const asha = DEV_ACCOUNTS[0]!.address;
    const ravi = DEV_ACCOUNTS[1]!.address;
    const meera = DEV_ACCOUNTS[2]!.address;

    this._owner = asha;
    this.activeAccount = initialAccount ?? asha;

    // Seed 10 ETH starting balances (adjusted as seeded bids lock ETH)
    const startBal = 10_000_000_000_000_000_000n;
    this.balances.set(keyAddr(asha), startBal);
    this.balances.set(keyAddr(ravi), startBal);
    this.balances.set(keyAddr(meera), startBal);

    this.seedInitialState(asha, ravi, meera);
  }

  private seedInitialState(asha: string, ravi: string, meera: string): void {
    const now = Math.floor(Date.now() / 1000);
    // Align to current hour boundary for clean board placement
    const hourNow = Math.floor(now / 3600) * 3600;
    const DAY = 86400;
    const HOUR = 3600;

    // Create 3 shared resources
    const r1 = this.internalCreateResource(asha, 'A100 Compute Rig · Lab B', 7200);
    const r2 = this.internalCreateResource(asha, 'Prusa XL Multi-Tool 3D', 3600);
    const r3 = this.internalCreateResource(asha, 'Acoustic Studio · Room 4', 3600);

    // Slot 1: Open bidding today + 2h, bidding ends in +55m (Ravi 6 vs Meera 4)
    const s1 = this.internalOpenSlot(r1, BigInt(hourNow + 2 * HOUR), BigInt(now + 3300));
    this.internalBid(s1, meera, 4);
    this.internalBid(s1, ravi, 6);

    // Slot 2: Open bidding tomorrow 10:00 (from today hourNow + 22h), Meera 9 vs Ravi 5
    const s2 = this.internalOpenSlot(r1, BigInt(hourNow + DAY), BigInt(now + 6 * HOUR));
    this.internalBid(s2, ravi, 5);
    this.internalBid(s2, meera, 9);

    // Slot 3: Open bidding tomorrow + 4h, no bids yet
    this.internalOpenSlot(r1, BigInt(hourNow + DAY + 4 * HOUR), BigInt(now + DAY));

    // Slot 4: Bidding ended recently (past biddingEnd, still in Bidding state so user can test Close Bidding)
    const s4 = this.internalOpenSlot(r2, BigInt(hourNow + 4 * HOUR), BigInt(now - 600));
    this.internalBid(s4, meera, 3);
    this.internalBid(s4, ravi, 5);

    // Slot 5: Awarded (start already passed, ready for Check-In or Mark No-Show by Asha)
    const s5 = this.internalOpenSlot(r1, BigInt(hourNow - 2 * HOUR), BigInt(hourNow - 4 * HOUR));
    this.internalBid(s5, meera, 5);
    this.internalBid(s5, ravi, 8);
    this.internalCloseBidding(s5);

    // Slot 6: Attended — Meera won (7 votes vs Ravi 3), checked in, Meera still has 40 units (0.040 ETH) refundable
    const s6 = this.internalOpenSlot(r1, BigInt(hourNow - DAY + 2 * HOUR), BigInt(hourNow - DAY));
    this.internalBid(s6, ravi, 3);
    this.internalBid(s6, meera, 7);
    this.internalCloseBidding(s6);
    this.internalCheckIn(s6);

    // Slot 7: Forfeited — Ravi won (6 votes = 0.036 ETH forfeited to Resource 1 commons), Meera has 2 votes (0.004 ETH) refundable
    const s7 = this.internalOpenSlot(r1, BigInt(hourNow - DAY - 3 * HOUR), BigInt(hourNow - DAY - 5 * HOUR));
    this.internalBid(s7, meera, 2);
    this.internalBid(s7, ravi, 6);
    this.internalCloseBidding(s7);
    this.internalMarkNoShow(s7);

    // Slot 8: NoBids — closed with 0 bids
    const s8 = this.internalOpenSlot(r2, BigInt(hourNow - DAY + HOUR), BigInt(hourNow - DAY - HOUR));
    this.internalCloseBidding(s8);

    // Slot 9: Resource 3 Open bidding today + 5h (Meera 4 votes)
    const s9 = this.internalOpenSlot(r3, BigInt(hourNow + 5 * HOUR), BigInt(now + 3 * HOUR));
    this.internalBid(s9, meera, 4);

    // Slot 10: Resource 3 Forfeited (Ravi 5 votes = 0.025 ETH forfeited to Resource 3 commons)
    const s10 = this.internalOpenSlot(r3, BigInt(hourNow - DAY + 3 * HOUR), BigInt(hourNow - DAY + HOUR));
    this.internalBid(s10, ravi, 5);
    this.internalCloseBidding(s10);
    this.internalMarkNoShow(s10);
  }

  private emit(ev: KairosEvent): void {
    this.events.push(ev);
    for (const fn of this.subscribers) {
      fn([ev]);
    }
  }

  private nextBlockAndHash(): { blockNumber: number; txHash: string } {
    this.blockNumber += 1;
    this.txSeq += 1;
    return {
      blockNumber: this.blockNumber,
      txHash: fakeTxHash(this.blockNumber, this.txSeq),
    };
  }

  private internalCreateResource(steward: string, name: string, slotSeconds: number): bigint {
    const id = this.nextResourceId;
    this.nextResourceId += 1n;
    this.resources.set(id, {
      id,
      name,
      steward,
      slotSeconds,
      active: true,
    });
    this.commonsMap.set(id, 0n);
    const { blockNumber, txHash } = this.nextBlockAndHash();
    this.events.push({
      type: 'ResourceCreated',
      blockNumber,
      txHash,
      resourceId: id,
      steward,
      name,
    });
    return id;
  }

  private internalOpenSlot(resourceId: bigint, start: bigint, biddingEnd: bigint): bigint {
    const id = this.nextSlotId;
    this.nextSlotId += 1n;
    this.slots.set(id, {
      id,
      resourceId,
      start,
      biddingEnd,
      state: SlotState.Bidding,
      topBidder: ZERO_ADDRESS,
      secondBidder: ZERO_ADDRESS,
      topVotes: 0,
      secondVotes: 0,
      price: 0n,
    });
    this.votesMap.set(id, new Map());
    this.lockedMap.set(id, new Map());
    const { blockNumber, txHash } = this.nextBlockAndHash();
    this.events.push({
      type: 'SlotOpened',
      blockNumber,
      txHash,
      slotId: id,
      resourceId,
      start,
      biddingEnd,
    });
    return id;
  }

  private internalBid(slotId: bigint, bidder: string, votes: number): void {
    const slot = this.slots.get(slotId)!;
    const vMap = this.votesMap.get(slotId)!;
    const lMap = this.lockedMap.get(slotId)!;
    const k = keyAddr(bidder);
    const oldVotes = vMap.get(k) ?? 0;
    const delta = bidDelta(votes, oldVotes, UNIT);

    const bal = this.balances.get(k) ?? 0n;
    this.balances.set(k, bal - delta);
    vMap.set(k, votes);
    lMap.set(k, (lMap.get(k) ?? 0n) + delta);

    const ranked = applyBidToRanking(slot, bidder, votes);
    slot.topBidder = ranked.topBidder;
    slot.secondBidder = ranked.secondBidder;
    slot.topVotes = ranked.topVotes;
    slot.secondVotes = ranked.secondVotes;

    const { blockNumber, txHash } = this.nextBlockAndHash();
    this.events.push({
      type: 'BidPlaced',
      blockNumber,
      txHash,
      slotId,
      bidder,
      votes,
      newTop: ranked.newTop,
    });
  }

  private internalCloseBidding(slotId: bigint): void {
    const slot = this.slots.get(slotId)!;
    const settled = computeSettlement(slot.topBidder, slot.secondVotes, UNIT);
    slot.state = settled.state;
    slot.price = settled.price;
    const { blockNumber, txHash } = this.nextBlockAndHash();
    this.events.push({
      type: 'BiddingClosed',
      blockNumber,
      txHash,
      slotId,
      winner: settled.winner,
      price: settled.price,
    });
  }

  private internalCheckIn(slotId: bigint): void {
    const slot = this.slots.get(slotId)!;
    slot.state = SlotState.Attended;
    const { blockNumber, txHash } = this.nextBlockAndHash();
    this.events.push({
      type: 'CheckedIn',
      blockNumber,
      txHash,
      slotId,
      winner: slot.topBidder,
    });
  }

  private internalMarkNoShow(slotId: bigint): void {
    const slot = this.slots.get(slotId)!;
    const lMap = this.lockedMap.get(slotId)!;
    const wk = keyAddr(slot.topBidder);
    const amount = lMap.get(wk) ?? 0n;
    lMap.set(wk, 0n);
    this.commonsMap.set(slot.resourceId, (this.commonsMap.get(slot.resourceId) ?? 0n) + amount);
    slot.state = SlotState.Forfeited;
    const { blockNumber, txHash } = this.nextBlockAndHash();
    this.events.push({
      type: 'NoShowForfeited',
      blockNumber,
      txHash,
      slotId,
      winner: slot.topBidder,
      amount,
    });
  }

  setActiveAccount(address: string): void {
    this.activeAccount = address;
    if (!this.balances.has(keyAddr(address))) {
      this.balances.set(keyAddr(address), 10_000_000_000_000_000_000n);
    }
  }

  decodeError(err: unknown): string {
    return decodeContractError(err);
  }

  async UNIT(): Promise<bigint> {
    return UNIT;
  }

  async MAX_VOTES(): Promise<number> {
    return MAX_VOTES;
  }

  async resourceCount(): Promise<bigint> {
    return BigInt(this.resources.size);
  }

  async slotCount(): Promise<bigint> {
    return BigInt(this.slots.size);
  }

  async getResource(id: bigint): Promise<Resource> {
    const res = this.resources.get(id);
    if (!res) throw new Error(`Resource ${id.toString()} not found`);
    return { ...res };
  }

  async getSlot(id: bigint): Promise<Slot> {
    const slot = this.slots.get(id);
    if (!slot) throw new Error(`Slot ${id.toString()} not found`);
    return { ...slot };
  }

  async votesOf(slotId: bigint, user: string): Promise<number> {
    return this.votesMap.get(slotId)?.get(keyAddr(user)) ?? 0;
  }

  async lockedOf(slotId: bigint, user: string): Promise<bigint> {
    return this.lockedMap.get(slotId)?.get(keyAddr(user)) ?? 0n;
  }

  async refundable(slotId: bigint, user: string): Promise<bigint> {
    const slot = this.slots.get(slotId);
    if (!slot) return 0n;
    const locked = await this.lockedOf(slotId, user);
    return computeRefundable({
      state: slot.state,
      topBidder: slot.topBidder,
      price: slot.price,
      locked,
      user,
    });
  }

  async commons(resourceId: bigint): Promise<bigint> {
    return this.commonsMap.get(resourceId) ?? 0n;
  }

  async costOf(votes: number): Promise<bigint> {
    return costOf(votes, UNIT);
  }

  async currentTime(): Promise<bigint> {
    return BigInt(Math.floor(Date.now() / 1000)) + this._demoOffset;
  }

  async demoMode(): Promise<boolean> {
    return this._demoMode;
  }

  async demoOffset(): Promise<bigint> {
    return this._demoOffset;
  }

  async owner(): Promise<string> {
    return this._owner;
  }

  async getBalance(address: string): Promise<bigint> {
    return this.balances.get(keyAddr(address)) ?? 10_000_000_000_000_000_000n;
  }

  async queryAllEvents(fromBlock = 0): Promise<KairosEvent[]> {
    return this.events.filter((e) => e.blockNumber >= fromBlock);
  }

  subscribe(handlers: {
    onEvents: (events: KairosEvent[]) => void;
    onNodeRestart?: (reason: string) => void;
    onError?: (err: unknown) => void;
  }): () => void {
    this.subscribers.add(handlers.onEvents);
    return () => {
      this.subscribers.delete(handlers.onEvents);
    };
  }

  private async simulateLatency(cb?: WriteCallbacks): Promise<{ blockNumber: number; txHash: string }> {
    const info = this.nextBlockAndHash();
    cb?.onSubmitted?.(info.txHash);
    await new Promise((r) => setTimeout(r, 320));
    return info;
  }

  async createResource(
    name: string,
    slotSeconds: number,
    cb?: WriteCallbacks,
  ): Promise<TxReceiptInfo> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Resource name cannot be empty');
    if (slotSeconds <= 0) throw new Error('Slot duration must be positive');

    const { blockNumber, txHash } = await this.simulateLatency(cb);
    const id = this.nextResourceId;
    this.nextResourceId += 1n;
    this.resources.set(id, {
      id,
      name: trimmed,
      steward: this.activeAccount,
      slotSeconds,
      active: true,
    });
    this.commonsMap.set(id, 0n);

    this.emit({
      type: 'ResourceCreated',
      blockNumber,
      txHash,
      resourceId: id,
      steward: this.activeAccount,
      name: trimmed,
    });

    return { hash: txHash, blockNumber };
  }

  async openSlot(
    resourceId: bigint,
    start: bigint,
    biddingEnd: bigint,
    cb?: WriteCallbacks,
  ): Promise<TxReceiptInfo> {
    const resource = this.resources.get(resourceId);
    if (!resource) throw new KairosContractError('WrongState');
    if (keyAddr(resource.steward) !== keyAddr(this.activeAccount)) {
      throw new KairosContractError('NotSteward');
    }
    if (biddingEnd >= start || start <= 0n || biddingEnd <= 0n) {
      throw new KairosContractError('WrongState');
    }

    const { blockNumber, txHash } = await this.simulateLatency(cb);
    const id = this.nextSlotId;
    this.nextSlotId += 1n;
    this.slots.set(id, {
      id,
      resourceId,
      start,
      biddingEnd,
      state: SlotState.Bidding,
      topBidder: ZERO_ADDRESS,
      secondBidder: ZERO_ADDRESS,
      topVotes: 0,
      secondVotes: 0,
      price: 0n,
    });
    this.votesMap.set(id, new Map());
    this.lockedMap.set(id, new Map());

    this.emit({
      type: 'SlotOpened',
      blockNumber,
      txHash,
      slotId: id,
      resourceId,
      start,
      biddingEnd,
    });

    return { hash: txHash, blockNumber };
  }

  async placeBid(slotId: bigint, votes: number, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    const slot = this.slots.get(slotId);
    if (!slot) throw new KairosContractError('WrongState');
    if (slot.state !== SlotState.Bidding) {
      throw new KairosContractError('WrongState');
    }
    const now = await this.currentTime();
    if (now >= slot.biddingEnd) {
      throw new KairosContractError('BiddingClosed');
    }
    if (!Number.isInteger(votes) || votes <= 0) {
      throw new KairosContractError('VotesNotHigher');
    }
    if (votes > MAX_VOTES) {
      throw new KairosContractError('VotesTooHigh');
    }

    const k = keyAddr(this.activeAccount);
    const vMap = this.votesMap.get(slotId)!;
    const lMap = this.lockedMap.get(slotId)!;
    const oldVotes = vMap.get(k) ?? 0;
    if (votes <= oldVotes) {
      throw new KairosContractError('VotesNotHigher');
    }

    const delta = bidDelta(votes, oldVotes, UNIT);
    const bal = this.balances.get(k) ?? 0n;
    if (bal < delta) {
      throw new Error('Insufficient ETH balance to cover the bid cost and gas');
    }

    const { blockNumber, txHash } = await this.simulateLatency(cb);

    this.balances.set(k, bal - delta);
    vMap.set(k, votes);
    lMap.set(k, (lMap.get(k) ?? 0n) + delta);

    const ranked = applyBidToRanking(slot, this.activeAccount, votes);
    slot.topBidder = ranked.topBidder;
    slot.secondBidder = ranked.secondBidder;
    slot.topVotes = ranked.topVotes;
    slot.secondVotes = ranked.secondVotes;

    this.emit({
      type: 'BidPlaced',
      blockNumber,
      txHash,
      slotId,
      bidder: this.activeAccount,
      votes,
      newTop: ranked.newTop,
    });

    return { hash: txHash, blockNumber };
  }

  async closeBidding(slotId: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    const slot = this.slots.get(slotId);
    if (!slot || slot.state !== SlotState.Bidding) {
      throw new KairosContractError('WrongState');
    }
    const now = await this.currentTime();
    if (now < slot.biddingEnd) {
      throw new KairosContractError('BiddingNotEnded');
    }

    const { blockNumber, txHash } = await this.simulateLatency(cb);
    const settled = computeSettlement(slot.topBidder, slot.secondVotes, UNIT);
    slot.state = settled.state;
    slot.price = settled.price;

    this.emit({
      type: 'BiddingClosed',
      blockNumber,
      txHash,
      slotId,
      winner: settled.winner,
      price: settled.price,
    });

    return { hash: txHash, blockNumber };
  }

  async claimRefund(slotId: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    const slot = this.slots.get(slotId);
    if (!slot) throw new KairosContractError('WrongState');
    const amount = await this.refundable(slotId, this.activeAccount);
    if (amount <= 0n) {
      throw new KairosContractError('NothingToClaim');
    }

    const { blockNumber, txHash } = await this.simulateLatency(cb);
    const k = keyAddr(this.activeAccount);
    const lMap = this.lockedMap.get(slotId)!;
    const prevLocked = lMap.get(k) ?? 0n;
    lMap.set(k, prevLocked - amount);
    this.balances.set(k, (this.balances.get(k) ?? 0n) + amount);

    this.emit({
      type: 'RefundClaimed',
      blockNumber,
      txHash,
      slotId,
      user: this.activeAccount,
      amount,
    });

    return { hash: txHash, blockNumber };
  }

  async checkIn(slotId: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    const slot = this.slots.get(slotId);
    if (!slot) throw new KairosContractError('WrongState');
    const resource = this.resources.get(slot.resourceId)!;
    if (keyAddr(resource.steward) !== keyAddr(this.activeAccount)) {
      throw new KairosContractError('NotSteward');
    }
    if (slot.state !== SlotState.Awarded) {
      throw new KairosContractError('WrongState');
    }

    const { blockNumber, txHash } = await this.simulateLatency(cb);
    slot.state = SlotState.Attended;

    this.emit({
      type: 'CheckedIn',
      blockNumber,
      txHash,
      slotId,
      winner: slot.topBidder,
    });

    return { hash: txHash, blockNumber };
  }

  async markNoShow(slotId: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    const slot = this.slots.get(slotId);
    if (!slot) throw new KairosContractError('WrongState');
    const resource = this.resources.get(slot.resourceId)!;
    if (keyAddr(resource.steward) !== keyAddr(this.activeAccount)) {
      throw new KairosContractError('NotSteward');
    }
    if (slot.state !== SlotState.Awarded) {
      throw new KairosContractError('WrongState');
    }
    const now = await this.currentTime();
    if (now < slot.start) {
      throw new KairosContractError('TooEarly');
    }

    const { blockNumber, txHash } = await this.simulateLatency(cb);
    const lMap = this.lockedMap.get(slotId)!;
    const wk = keyAddr(slot.topBidder);
    const amount = lMap.get(wk) ?? 0n;
    lMap.set(wk, 0n);
    this.commonsMap.set(slot.resourceId, (this.commonsMap.get(slot.resourceId) ?? 0n) + amount);
    slot.state = SlotState.Forfeited;

    this.emit({
      type: 'NoShowForfeited',
      blockNumber,
      txHash,
      slotId,
      winner: slot.topBidder,
      amount,
    });

    return { hash: txHash, blockNumber };
  }

  async withdrawCommons(
    resourceId: bigint,
    to: string,
    amount: bigint,
    cb?: WriteCallbacks,
  ): Promise<TxReceiptInfo> {
    const resource = this.resources.get(resourceId);
    if (!resource) throw new KairosContractError('WrongState');
    if (keyAddr(resource.steward) !== keyAddr(this.activeAccount)) {
      throw new KairosContractError('NotSteward');
    }
    const avail = this.commonsMap.get(resourceId) ?? 0n;
    if (amount <= 0n || amount > avail) {
      throw new KairosContractError('NothingToClaim');
    }

    const { blockNumber, txHash } = await this.simulateLatency(cb);
    this.commonsMap.set(resourceId, avail - amount);
    this.balances.set(keyAddr(to), (this.balances.get(keyAddr(to)) ?? 0n) + amount);

    this.emit({
      type: 'CommonsWithdrawn',
      blockNumber,
      txHash,
      resourceId,
      to,
      amount,
    });

    return { hash: txHash, blockNumber };
  }

  async setDemoOffset(seconds: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    if (!this._demoMode) {
      throw new KairosContractError('DemoModeOff');
    }
    if (keyAddr(this.activeAccount) !== keyAddr(this._owner)) {
      throw new KairosContractError('NotOwner');
    }

    const { blockNumber, txHash } = await this.simulateLatency(cb);
    this._demoOffset = seconds;

    this.emit({
      type: 'DemoOffsetChanged',
      blockNumber,
      txHash,
      offset: seconds,
    });

    return { hash: txHash, blockNumber };
  }
}
