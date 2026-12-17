import {
  Contract,
  EventLog,
  Interface,
  InterfaceAbi,
  JsonRpcProvider,
  Log,
  Signer,
  TransactionReceipt,
  TransactionResponse,
} from 'ethers';
import { SlotState } from '../costs';
import type { DeploymentConfig } from '../deployment';
import { decodeContractError } from '../errors';
import type {
  KairosClient,
  KairosEvent,
  Resource,
  Slot,
  TxReceiptInfo,
  WriteCallbacks,
} from './KairosClient';

export class ChainClient implements KairosClient {
  readonly mode = 'chain' as const;

  readonly provider: JsonRpcProvider;
  readonly deployment: DeploymentConfig;
  readonly iface: Interface;
  private readContract: Contract;
  private signer: Signer | null;
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(deployment: DeploymentConfig, provider: JsonRpcProvider, initialSigner: Signer | null) {
    this.deployment = deployment;
    this.provider = provider;
    this.signer = initialSigner;
    this.iface = new Interface(deployment.abi as InterfaceAbi);
    this.readContract = new Contract(deployment.address, this.iface, this.provider);
  }

  setSigner(signer: Signer | null): void {
    this.signer = signer;
  }

  setActiveAccount(): void {
    // Signer is updated via setSigner when wallet changes
  }

  decodeError(err: unknown): string {
    return decodeContractError(err, this.iface);
  }

  private getWriteContract(): Contract {
    if (!this.signer) {
      throw new Error('No wallet signer connected');
    }
    return new Contract(this.deployment.address, this.iface, this.signer);
  }

  private enqueueWrite<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(fn, fn);
    this.writeQueue = next.catch(() => undefined);
    return next;
  }

  private async runWrite(
    method: string,
    args: unknown[],
    overrides: { value?: bigint } = {},
    cb?: WriteCallbacks,
  ): Promise<TxReceiptInfo> {
    return this.enqueueWrite(async () => {
      const contract = this.getWriteContract();
      const fn = contract.getFunction(method);

      // Preflight with staticCall so custom errors surface without wallet popups
      try {
        await fn.staticCall(...args, overrides);
      } catch (preflightErr) {
        throw new Error(this.decodeError(preflightErr));
      }

      try {
        const tx = (await fn(...args, overrides)) as TransactionResponse;
        cb?.onSubmitted?.(tx.hash);
        const receipt = (await tx.wait()) as TransactionReceipt | null;
        return {
          hash: tx.hash,
          blockNumber: receipt?.blockNumber ?? 0,
        };
      } catch (sendErr) {
        throw new Error(this.decodeError(sendErr));
      }
    });
  }

  // ---- Views ----

  async UNIT(): Promise<bigint> {
    return BigInt(await this.readContract.getFunction('UNIT')());
  }

  async MAX_VOTES(): Promise<number> {
    return Number(await this.readContract.getFunction('MAX_VOTES')());
  }

  async resourceCount(): Promise<bigint> {
    return BigInt(await this.readContract.getFunction('resourceCount')());
  }

  async slotCount(): Promise<bigint> {
    return BigInt(await this.readContract.getFunction('slotCount')());
  }

  async getResource(id: bigint): Promise<Resource> {
    const raw = await this.readContract.getFunction('getResource')(id);
    return {
      id,
      name: String(raw.name ?? raw[0]),
      steward: String(raw.steward ?? raw[1]),
      slotSeconds: Number(raw.slotSeconds ?? raw[2]),
      active: Boolean(raw.active ?? raw[3]),
    };
  }

  async getSlot(id: bigint): Promise<Slot> {
    const raw = await this.readContract.getFunction('getSlot')(id);
    return {
      id,
      resourceId: BigInt(raw.resourceId ?? raw[0]),
      start: BigInt(raw.start ?? raw[1]),
      biddingEnd: BigInt(raw.biddingEnd ?? raw[2]),
      state: Number(raw.state ?? raw[3]) as SlotState,
      topBidder: String(raw.topBidder ?? raw[4]),
      secondBidder: String(raw.secondBidder ?? raw[5]),
      topVotes: Number(raw.topVotes ?? raw[6]),
      secondVotes: Number(raw.secondVotes ?? raw[7]),
      price: BigInt(raw.price ?? raw[8]),
    };
  }

  async votesOf(slotId: bigint, user: string): Promise<number> {
    return Number(await this.readContract.getFunction('votesOf')(slotId, user));
  }

  async lockedOf(slotId: bigint, user: string): Promise<bigint> {
    return BigInt(await this.readContract.getFunction('lockedOf')(slotId, user));
  }

  async refundable(slotId: bigint, user: string): Promise<bigint> {
    return BigInt(await this.readContract.getFunction('refundable')(slotId, user));
  }

  async commons(resourceId: bigint): Promise<bigint> {
    return BigInt(await this.readContract.getFunction('commons')(resourceId));
  }

  async costOf(votes: number): Promise<bigint> {
    return BigInt(await this.readContract.getFunction('costOf')(votes));
  }

  async currentTime(): Promise<bigint> {
    return BigInt(await this.readContract.getFunction('currentTime')());
  }

  async demoMode(): Promise<boolean> {
    return Boolean(await this.readContract.getFunction('demoMode')());
  }

  async demoOffset(): Promise<bigint> {
    return BigInt(await this.readContract.getFunction('demoOffset')());
  }

  async owner(): Promise<string> {
    return String(await this.readContract.getFunction('owner')());
  }

  async getBalance(address: string): Promise<bigint> {
    return BigInt(await this.provider.getBalance(address));
  }

  // ---- Events & Live Sync ----

  private parseLogEntry(log: Log | EventLog): KairosEvent | null {
    try {
      const parsed = this.iface.parseLog({
        topics: [...log.topics],
        data: log.data,
      });
      if (!parsed) return null;

      const blockNumber = log.blockNumber;
      const txHash = log.transactionHash;
      const a = parsed.args;

      switch (parsed.name) {
        case 'ResourceCreated':
          return {
            type: 'ResourceCreated',
            blockNumber,
            txHash,
            resourceId: BigInt(a.resourceId ?? a[0]),
            steward: String(a.steward ?? a[1]),
            name: String(a.name ?? a[2]),
          };
        case 'SlotOpened':
          return {
            type: 'SlotOpened',
            blockNumber,
            txHash,
            slotId: BigInt(a.slotId ?? a[0]),
            resourceId: BigInt(a.resourceId ?? a[1]),
            start: BigInt(a.start ?? a[2]),
            biddingEnd: BigInt(a.biddingEnd ?? a[3]),
          };
        case 'BidPlaced':
          return {
            type: 'BidPlaced',
            blockNumber,
            txHash,
            slotId: BigInt(a.slotId ?? a[0]),
            bidder: String(a.bidder ?? a[1]),
            votes: Number(a.votes ?? a[2]),
            newTop: Boolean(a.newTop ?? a[3]),
          };
        case 'BiddingClosed':
          return {
            type: 'BiddingClosed',
            blockNumber,
            txHash,
            slotId: BigInt(a.slotId ?? a[0]),
            winner: String(a.winner ?? a[1]),
            price: BigInt(a.price ?? a[2]),
          };
        case 'RefundClaimed':
          return {
            type: 'RefundClaimed',
            blockNumber,
            txHash,
            slotId: BigInt(a.slotId ?? a[0]),
            user: String(a.user ?? a[1]),
            amount: BigInt(a.amount ?? a[2]),
          };
        case 'CheckedIn':
          return {
            type: 'CheckedIn',
            blockNumber,
            txHash,
            slotId: BigInt(a.slotId ?? a[0]),
            winner: String(a.winner ?? a[1]),
          };
        case 'NoShowForfeited':
          return {
            type: 'NoShowForfeited',
            blockNumber,
            txHash,
            slotId: BigInt(a.slotId ?? a[0]),
            winner: String(a.winner ?? a[1]),
            amount: BigInt(a.amount ?? a[2]),
          };
        case 'CommonsWithdrawn':
          return {
            type: 'CommonsWithdrawn',
            blockNumber,
            txHash,
            resourceId: BigInt(a.resourceId ?? a[0]),
            to: String(a.to ?? a[1]),
            amount: BigInt(a.amount ?? a[2]),
          };
        case 'DemoOffsetChanged':
          return {
            type: 'DemoOffsetChanged',
            blockNumber,
            txHash,
            offset: BigInt(a.offset ?? a[0]),
          };
        default:
          return null;
      }
    } catch {
      return null;
    }
  }

  async queryAllEvents(fromBlock = 0): Promise<KairosEvent[]> {
    const logs = await this.provider.getLogs({
      address: this.deployment.address,
      fromBlock,
      toBlock: 'latest',
    });
    const out: KairosEvent[] = [];
    for (const log of logs) {
      const ev = this.parseLogEntry(log);
      if (ev) out.push(ev);
    }
    return out;
  }

  subscribe(handlers: {
    onEvents: (events: KairosEvent[]) => void;
    onNodeRestart?: (reason: string) => void;
    onError?: (err: unknown) => void;
  }): () => void {
    let active = true;
    let lastProcessedBlock = -1;
    let knownChainId: number | null = null;
    const seenKeys = new Set<string>();

    const logKey = (log: Log) => `${log.transactionHash}:${log.index}`;

    const emitLogs = (logs: Log[]) => {
      const events: KairosEvent[] = [];
      for (const log of logs) {
        const key = logKey(log);
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        const ev = this.parseLogEntry(log);
        if (ev) events.push(ev);
      }
      if (events.length > 0) {
        handlers.onEvents(events);
      }
    };

    const poll = async () => {
      if (!active) return;
      try {
        const [network, latestBlock] = await Promise.all([
          this.provider.getNetwork(),
          this.provider.getBlockNumber(),
        ]);
        const cid = Number(network.chainId);

        if (knownChainId !== null && cid !== knownChainId) {
          handlers.onNodeRestart?.('Chain ID changed (node restarted)');
          return;
        }
        knownChainId = cid;

        if (lastProcessedBlock !== -1 && latestBlock < lastProcessedBlock) {
          handlers.onNodeRestart?.('Block height reset (local node restarted)');
          return;
        }

        if (lastProcessedBlock === -1) {
          lastProcessedBlock = latestBlock;
          return;
        }

        if (latestBlock > lastProcessedBlock) {
          const logs = await this.provider.getLogs({
            address: this.deployment.address,
            fromBlock: lastProcessedBlock + 1,
            toBlock: latestBlock,
          });
          lastProcessedBlock = latestBlock;
          if (logs.length > 0) {
            emitLogs(logs);
          }
        }
      } catch (err) {
        handlers.onError?.(err);
      }
    };

    // Real-time provider log listener paired with 1s queryFilter-style polling
    const filter = { address: this.deployment.address };
    const listener = (log: Log) => {
      if (!active) return;
      emitLogs([log]);
    };
    this.provider.on(filter, listener);

    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 1000);

    return () => {
      active = false;
      window.clearInterval(timer);
      this.provider.off(filter, listener);
    };
  }

  // ---- Writes ----

  createResource(name: string, slotSeconds: number, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    return this.runWrite('createResource', [name, slotSeconds], {}, cb);
  }

  openSlot(
    resourceId: bigint,
    start: bigint,
    biddingEnd: bigint,
    cb?: WriteCallbacks,
  ): Promise<TxReceiptInfo> {
    return this.runWrite('openSlot', [resourceId, start, biddingEnd], {}, cb);
  }

  async placeBid(slotId: bigint, votes: number, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    if (!this.signer) {
      throw new Error('No wallet signer connected');
    }
    const addr = await this.signer.getAddress();
    const [oldVotes, targetCost] = await Promise.all([
      this.votesOf(slotId, addr),
      this.costOf(votes),
    ]);
    const oldCost = oldVotes > 0 ? await this.costOf(oldVotes) : 0n;
    const value = targetCost > oldCost ? targetCost - oldCost : 0n;
    return this.runWrite('placeBid', [slotId, votes], { value }, cb);
  }

  closeBidding(slotId: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    return this.runWrite('closeBidding', [slotId], {}, cb);
  }

  claimRefund(slotId: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    return this.runWrite('claimRefund', [slotId], {}, cb);
  }

  checkIn(slotId: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    return this.runWrite('checkIn', [slotId], {}, cb);
  }

  markNoShow(slotId: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    return this.runWrite('markNoShow', [slotId], {}, cb);
  }

  withdrawCommons(
    resourceId: bigint,
    to: string,
    amount: bigint,
    cb?: WriteCallbacks,
  ): Promise<TxReceiptInfo> {
    return this.runWrite('withdrawCommons', [resourceId, to, amount], {}, cb);
  }

  setDemoOffset(seconds: bigint, cb?: WriteCallbacks): Promise<TxReceiptInfo> {
    return this.runWrite('setDemoOffset', [seconds], {}, cb);
  }
}
