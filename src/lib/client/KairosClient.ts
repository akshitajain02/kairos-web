import type { SlotState } from '../costs';

export interface Resource {
  id: bigint;
  name: string;
  steward: string;
  slotSeconds: number;
  active: boolean;
}

export interface Slot {
  id: bigint;
  resourceId: bigint;
  start: bigint;
  biddingEnd: bigint;
  state: SlotState;
  topBidder: string;
  secondBidder: string;
  topVotes: number;
  secondVotes: number;
  price: bigint;
}

export interface UserSlotPosition {
  votes: number;
  locked: bigint;
  refundable: bigint;
}

export type KairosEvent =
  | {
      type: 'ResourceCreated';
      blockNumber: number;
      txHash: string;
      resourceId: bigint;
      steward: string;
      name: string;
    }
  | {
      type: 'SlotOpened';
      blockNumber: number;
      txHash: string;
      slotId: bigint;
      resourceId: bigint;
      start: bigint;
      biddingEnd: bigint;
    }
  | {
      type: 'BidPlaced';
      blockNumber: number;
      txHash: string;
      slotId: bigint;
      bidder: string;
      votes: number;
      newTop: boolean;
    }
  | {
      type: 'BiddingClosed';
      blockNumber: number;
      txHash: string;
      slotId: bigint;
      winner: string;
      price: bigint;
    }
  | {
      type: 'RefundClaimed';
      blockNumber: number;
      txHash: string;
      slotId: bigint;
      user: string;
      amount: bigint;
    }
  | {
      type: 'CheckedIn';
      blockNumber: number;
      txHash: string;
      slotId: bigint;
      winner: string;
    }
  | {
      type: 'NoShowForfeited';
      blockNumber: number;
      txHash: string;
      slotId: bigint;
      winner: string;
      amount: bigint;
    }
  | {
      type: 'CommonsWithdrawn';
      blockNumber: number;
      txHash: string;
      resourceId: bigint;
      to: string;
      amount: bigint;
    }
  | {
      type: 'DemoOffsetChanged';
      blockNumber: number;
      txHash: string;
      offset: bigint;
    };

export interface TxReceiptInfo {
  hash: string;
  blockNumber: number;
}

export interface WriteCallbacks {
  onSubmitted?: (txHash: string) => void;
}

export interface KairosClient {
  readonly mode: 'mock' | 'chain';

  // Constants & global views
  UNIT(): Promise<bigint>;
  MAX_VOTES(): Promise<number>;
  resourceCount(): Promise<bigint>;
  slotCount(): Promise<bigint>;
  getResource(id: bigint): Promise<Resource>;
  getSlot(id: bigint): Promise<Slot>;
  votesOf(slotId: bigint, user: string): Promise<number>;
  lockedOf(slotId: bigint, user: string): Promise<bigint>;
  refundable(slotId: bigint, user: string): Promise<bigint>;
  commons(resourceId: bigint): Promise<bigint>;
  costOf(votes: number): Promise<bigint>;
  currentTime(): Promise<bigint>;
  demoMode(): Promise<boolean>;
  demoOffset(): Promise<bigint>;
  owner(): Promise<string>;
  getBalance(address: string): Promise<bigint>;

  // Event history & live updates
  queryAllEvents(fromBlock?: number): Promise<KairosEvent[]>;
  subscribe(handlers: {
    onEvents: (events: KairosEvent[]) => void;
    onNodeRestart?: (reason: string) => void;
    onError?: (err: unknown) => void;
  }): () => void;

  // Writes (all preflight-checked and returning tx hash)
  createResource(name: string, slotSeconds: number, cb?: WriteCallbacks): Promise<TxReceiptInfo>;
  openSlot(
    resourceId: bigint,
    start: bigint,
    biddingEnd: bigint,
    cb?: WriteCallbacks,
  ): Promise<TxReceiptInfo>;
  placeBid(slotId: bigint, votes: number, cb?: WriteCallbacks): Promise<TxReceiptInfo>;
  closeBidding(slotId: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo>;
  claimRefund(slotId: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo>;
  checkIn(slotId: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo>;
  markNoShow(slotId: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo>;
  withdrawCommons(
    resourceId: bigint,
    to: string,
    amount: bigint,
    cb?: WriteCallbacks,
  ): Promise<TxReceiptInfo>;
  setDemoOffset(seconds: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo>;

  // Signer management
  setActiveAccount(address: string): void;
  decodeError(err: unknown): string;
}
