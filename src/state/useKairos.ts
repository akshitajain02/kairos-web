import { JsonRpcProvider } from 'ethers';
import { create } from 'zustand';
import { MAX_VOTES, UNIT } from '../lib/costs';
import { ChainClient } from '../lib/client/ChainClient';
import type {
  KairosClient,
  KairosEvent,
  Resource,
  Slot,
  UserSlotPosition,
} from '../lib/client/KairosClient';
import { MockClient } from '../lib/client/MockClient';
import {
  type DeploymentConfig,
  getBundledDeployment,
  isDeploymentValid,
  loadDeployment,
} from '../lib/deployment';
import {
  DEV_ACCOUNTS,
  type WalletKind,
  connectMetaMask,
  createDevSigner,
} from '../lib/wallet';

export type TxPhase = 'idle' | 'pending' | 'success' | 'failure';

export interface TxStatusEntry {
  phase: TxPhase;
  txHash?: string;
  error?: string;
  updatedAt: number;
}

export interface ToastItem {
  id: string;
  kind: 'info' | 'pending' | 'success' | 'error';
  title: string;
  detail?: string;
  txHash?: string;
}

export interface SettlementFx {
  id: string;
  kind: 'forfeit' | 'refund';
  slotId: string;
  resourceId: string;
}

interface KairosStore {
  // Initialization & mode
  initialized: boolean;
  loading: boolean;
  mode: 'mock' | 'chain';
  fallbackReason: string | null;
  deployment: DeploymentConfig;
  client: KairosClient | null;

  // Chain constants & clock
  unit: bigint;
  maxVotes: number;
  ownerAddress: string;
  demoMode: boolean;
  demoOffset: bigint;
  contractTime: number;

  // Wallet
  walletKind: WalletKind;
  devAccountIndex: number;
  address: string;
  balance: bigint;
  networkName: string;

  // Domain state (read strictly from client)
  resources: Resource[];
  slots: Slot[];
  positions: Record<string, UserSlotPosition>; // key: slotId.toString()
  commonsByResource: Record<string, bigint>; // key: resourceId.toString()
  events: KairosEvent[];

  // UI feedback
  selectedResourceId: string | null;
  selectedSlotId: string | null;
  txStatuses: Record<string, TxStatusEntry>;
  toasts: ToastItem[];
  pulsedSlotId: string | null;
  settlementFx: SettlementFx | null;

  // Actions
  init: () => Promise<void>;
  switchMode: (target: 'mock' | 'chain') => Promise<void>;
  selectDevAccount: (index: number) => Promise<void>;
  connectMetaMaskWallet: () => Promise<void>;
  setSelectedResourceId: (id: string | null) => void;
  setSelectedSlotId: (id: string | null) => void;
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => string;
  clearSettlementFx: (id: string) => void;
  refreshUserState: () => Promise<void>;
  runTx: (
    txKey: string,
    label: string,
    action: (
      client: KairosClient,
      cb: { onSubmitted: (txHash: string) => void },
    ) => Promise<{ hash: string; blockNumber: number }>,
    options?: { affectedSlotId?: string },
  ) => Promise<boolean>;
}

let unsubscribeClient: (() => void) | null = null;
let timeSyncTimer: number | null = null;
let timeTickTimer: number | null = null;
let mockSingleton: MockClient | null = null;

function getMockClient(initialAddress: string): MockClient {
  if (!mockSingleton) {
    mockSingleton = new MockClient(initialAddress);
  } else {
    mockSingleton.setActiveAccount(initialAddress);
  }
  return mockSingleton;
}

async function probeChainRpc(dep: DeploymentConfig): Promise<{ ok: boolean; reason?: string; provider?: JsonRpcProvider }> {
  if (!isDeploymentValid(dep)) {
    return {
      ok: false,
      reason: 'Contract is not deployed yet (placeholder deployment.json). Using Mock mode.',
    };
  }
  try {
    const provider = new JsonRpcProvider(dep.rpcUrl, dep.chainId, { staticNetwork: true });
    const timeout = new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error('RPC timeout after 2s')), 2000),
    );
    const block = await Promise.race([provider.getBlockNumber(), timeout]);
    if (typeof block !== 'number') {
      return { ok: false, reason: 'Local RPC returned invalid block number. Using Mock mode.' };
    }
    const code = await Promise.race([provider.getCode(dep.address), timeout]);
    if (!code || code === '0x') {
      return {
        ok: false,
        reason: `No contract code at ${dep.address.slice(0, 8)}…. Using Mock mode.`,
      };
    }
    return { ok: true, provider };
  } catch {
    return {
      ok: false,
      reason: `Local node at ${dep.rpcUrl} did not respond within 2s. Using Mock mode.`,
    };
  }
}

export const useKairos = create<KairosStore>((set, get) => {
  const stopLoops = () => {
    if (unsubscribeClient) {
      unsubscribeClient();
      unsubscribeClient = null;
    }
    if (timeSyncTimer !== null) {
      window.clearInterval(timeSyncTimer);
      timeSyncTimer = null;
    }
    if (timeTickTimer !== null) {
      window.clearInterval(timeTickTimer);
      timeTickTimer = null;
    }
  };

  const pushToast = (toast: Omit<ToastItem, 'id'>): string => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-4), { ...toast, id }] }));
    if (toast.kind !== 'pending') {
      window.setTimeout(() => {
        get().dismissToast(id);
      }, 5200);
    }
    return id;
  };

  const loadAllFromClient = async (client: KairosClient, userAddr: string) => {
    set({ loading: true });
    try {
      const [unit, maxVotes, resCount, slCount, curTime, dMode, dOffset, ownerAddr, balance, events] =
        await Promise.all([
          client.UNIT(),
          client.MAX_VOTES(),
          client.resourceCount(),
          client.slotCount(),
          client.currentTime(),
          client.demoMode(),
          client.demoOffset(),
          client.owner(),
          client.getBalance(userAddr),
          client.queryAllEvents(0),
        ]);

      const resourceIds: bigint[] = [];
      for (let i = 1n; i <= resCount; i += 1n) resourceIds.push(i);
      const slotIds: bigint[] = [];
      for (let i = 1n; i <= slCount; i += 1n) slotIds.push(i);

      const [resources, commonsValues, slots] = await Promise.all([
        Promise.all(resourceIds.map((id) => client.getResource(id))),
        Promise.all(resourceIds.map((id) => client.commons(id))),
        Promise.all(slotIds.map((id) => client.getSlot(id))),
      ]);

      const commonsByResource: Record<string, bigint> = {};
      resourceIds.forEach((id, idx) => {
        commonsByResource[id.toString()] = commonsValues[idx] ?? 0n;
      });

      const posEntries = await Promise.all(
        slots.map(async (slot) => {
          const [votes, locked, ref] = await Promise.all([
            client.votesOf(slot.id, userAddr),
            client.lockedOf(slot.id, userAddr),
            client.refundable(slot.id, userAddr),
          ]);
          return [slot.id.toString(), { votes, locked, refundable: ref }] as const;
        }),
      );

      const positions: Record<string, UserSlotPosition> = Object.fromEntries(posEntries);

      set((s) => ({
        loading: false,
        initialized: true,
        unit,
        maxVotes,
        contractTime: Number(curTime),
        demoMode: dMode,
        demoOffset: dOffset,
        ownerAddress: ownerAddr,
        balance,
        resources,
        slots,
        commonsByResource,
        positions,
        events,
        selectedResourceId:
          s.selectedResourceId && resources.some((r) => r.id.toString() === s.selectedResourceId)
            ? s.selectedResourceId
            : resources[0]?.id.toString() ?? null,
      }));
    } catch (err) {
      set({ loading: false, initialized: true });
      pushToast({
        kind: 'error',
        title: 'Failed to read contract state',
        detail: client.decodeError(err),
      });
    }
  };

  const refreshSlotAndUser = async (client: KairosClient, slotId: bigint, userAddr: string) => {
    try {
      const [slot, votes, locked, ref, balance] = await Promise.all([
        client.getSlot(slotId),
        client.votesOf(slotId, userAddr),
        client.lockedOf(slotId, userAddr),
        client.refundable(slotId, userAddr),
        client.getBalance(userAddr),
      ]);
      const commonsVal = await client.commons(slot.resourceId);

      set((s) => {
        const exists = s.slots.some((item) => item.id === slot.id);
        const slots = exists
          ? s.slots.map((item) => (item.id === slot.id ? slot : item))
          : [...s.slots, slot];
        return {
          slots,
          balance,
          commonsByResource: {
            ...s.commonsByResource,
            [slot.resourceId.toString()]: commonsVal,
          },
          positions: {
            ...s.positions,
            [slot.id.toString()]: { votes, locked, refundable: ref },
          },
        };
      });
    } catch (err) {
      console.error('Error refreshing slot:', err);
    }
  };

  const attachSubscriptions = (client: KairosClient) => {
    stopLoops();

    // Sync contract currentTime() every 5 seconds and tick locally every 1 second
    timeSyncTimer = window.setInterval(() => {
      void client.currentTime().then((t) => {
        set({ contractTime: Number(t) });
      }).catch(() => undefined);
    }, 5000);

    timeTickTimer = window.setInterval(() => {
      set((s) => ({ contractTime: s.contractTime + 1 }));
    }, 1000);

    unsubscribeClient = client.subscribe({
      onEvents: async (incoming) => {
        const userAddr = get().address;
        set((s) => ({ events: [...s.events, ...incoming] }));

        const touchedSlots = new Set<string>();
        const touchedResources = new Set<string>();
        let refreshTime = false;
        let refreshBalance = false;

        for (const ev of incoming) {
          switch (ev.type) {
            case 'ResourceCreated':
              touchedResources.add(ev.resourceId.toString());
              break;
            case 'SlotOpened':
            case 'BidPlaced':
            case 'BiddingClosed':
            case 'CheckedIn':
              touchedSlots.add(ev.slotId.toString());
              break;
            case 'RefundClaimed':
              touchedSlots.add(ev.slotId.toString());
              if (ev.user.toLowerCase() === userAddr.toLowerCase()) {
                refreshBalance = true;
                const slot = get().slots.find((sl) => sl.id === ev.slotId);
                if (slot) {
                  set({
                    settlementFx: {
                      id: `${Date.now()}-${ev.slotId.toString()}`,
                      kind: 'refund',
                      slotId: ev.slotId.toString(),
                      resourceId: slot.resourceId.toString(),
                    },
                  });
                }
              }
              break;
            case 'NoShowForfeited': {
              touchedSlots.add(ev.slotId.toString());
              const slot = get().slots.find((sl) => sl.id === ev.slotId);
              if (slot) {
                set({
                  settlementFx: {
                    id: `${Date.now()}-${ev.slotId.toString()}`,
                    kind: 'forfeit',
                    slotId: ev.slotId.toString(),
                    resourceId: slot.resourceId.toString(),
                  },
                });
              }
              break;
            }
            case 'CommonsWithdrawn':
              touchedResources.add(ev.resourceId.toString());
              refreshBalance = true;
              break;
            case 'DemoOffsetChanged':
              refreshTime = true;
              break;
          }
        }

        for (const resIdStr of touchedResources) {
          try {
            const rid = BigInt(resIdStr);
            const [res, com] = await Promise.all([client.getResource(rid), client.commons(rid)]);
            set((s) => {
              const exists = s.resources.some((r) => r.id === res.id);
              const resources = exists
                ? s.resources.map((r) => (r.id === res.id ? res : r))
                : [...s.resources, res];
              return {
                resources,
                commonsByResource: { ...s.commonsByResource, [resIdStr]: com },
              };
            });
          } catch (err) {
            console.error('Error refreshing resource:', err);
          }
        }

        for (const slotIdStr of touchedSlots) {
          await refreshSlotAndUser(client, BigInt(slotIdStr), userAddr);
        }

        if (refreshBalance) {
          const bal = await client.getBalance(userAddr).catch(() => get().balance);
          set({ balance: bal });
        }

        if (refreshTime) {
          const [t, offset] = await Promise.all([client.currentTime(), client.demoOffset()]);
          set({ contractTime: Number(t), demoOffset: offset });
        }
      },
      onNodeRestart: async (reason) => {
        pushToast({
          kind: 'info',
          title: 'Local chain restarted',
          detail: `${reason}. Reloading deployment.json and refreshing state.`,
        });
        set({
          resources: [],
          slots: [],
          positions: {},
          commonsByResource: {},
          events: [],
        });
        await get().init();
      },
      onError: (err) => {
        console.error('Subscription poll error:', err);
      },
    });
  };

  const activateMock = async (reason: string | null) => {
    const devAcc = DEV_ACCOUNTS[get().devAccountIndex] ?? DEV_ACCOUNTS[0]!;
    const mock = getMockClient(devAcc.address);
    set({
      mode: 'mock',
      fallbackReason: reason,
      client: mock,
      walletKind: 'dev',
      address: devAcc.address,
      networkName: 'Mock Simulation',
    });
    await loadAllFromClient(mock, devAcc.address);
    attachSubscriptions(mock);
  };

  const activateChain = async (dep: DeploymentConfig, provider: JsonRpcProvider) => {
    const state = get();
    let signer;
    let address: string;
    let walletKind = state.walletKind;
    let networkName = `Hardhat ${dep.chainId}`;

    if (walletKind === 'metamask') {
      try {
        const mm = await connectMetaMask(dep.chainId, dep.rpcUrl);
        signer = mm.signer;
        address = mm.address;
        networkName = `MetaMask (${dep.chainId})`;
      } catch {
        walletKind = 'dev';
        const dev = createDevSigner(state.devAccountIndex, provider);
        signer = dev.signer;
        address = dev.address;
      }
    } else {
      const dev = createDevSigner(state.devAccountIndex, provider);
      signer = dev.signer;
      address = dev.address;
    }

    const chainClient = new ChainClient(dep, provider, signer);
    set({
      mode: 'chain',
      fallbackReason: null,
      deployment: dep,
      client: chainClient,
      walletKind,
      address,
      networkName,
    });
    await loadAllFromClient(chainClient, address);
    attachSubscriptions(chainClient);
  };

  return {
    initialized: false,
    loading: true,
    mode: 'mock',
    fallbackReason: null,
    deployment: getBundledDeployment(),
    client: null,

    unit: UNIT,
    maxVotes: MAX_VOTES,
    ownerAddress: DEV_ACCOUNTS[0]!.address,
    demoMode: true,
    demoOffset: 0n,
    contractTime: Math.floor(Date.now() / 1000),

    walletKind: 'dev',
    devAccountIndex: 0,
    address: DEV_ACCOUNTS[0]!.address,
    balance: 10_000_000_000_000_000_000n,
    networkName: 'Mock Simulation',

    resources: [],
    slots: [],
    positions: {},
    commonsByResource: {},
    events: [],

    selectedResourceId: null,
    selectedSlotId: null,
    txStatuses: {},
    toasts: [],
    pulsedSlotId: null,
    settlementFx: null,

    init: async () => {
      const dep = await loadDeployment();
      set({ deployment: dep });
      const probe = await probeChainRpc(dep);
      if (probe.ok && probe.provider) {
        await activateChain(dep, probe.provider);
      } else {
        await activateMock(probe.reason ?? 'Switched to Mock mode');
        if (probe.reason) {
          pushToast({
            kind: 'info',
            title: 'Started in Mock mode',
            detail: probe.reason,
          });
        }
      }
    },

    switchMode: async (target) => {
      if (target === 'mock') {
        await activateMock(null);
        pushToast({
          kind: 'info',
          title: 'Switched to Mock mode',
          detail: 'Running local in-memory simulation with demo data.',
        });
        return;
      }

      const dep = await loadDeployment();
      set({ deployment: dep });
      const probe = await probeChainRpc(dep);
      if (!probe.ok || !probe.provider) {
        pushToast({
          kind: 'error',
          title: 'Cannot switch to Chain mode',
          detail: probe.reason ?? 'Contract unavailable on local RPC.',
        });
        return;
      }
      await activateChain(dep, probe.provider);
      pushToast({
        kind: 'success',
        title: 'Connected to Chain mode',
        detail: `Using contract ${dep.address.slice(0, 8)}… on chain ${dep.chainId}.`,
      });
    },

    selectDevAccount: async (index) => {
      const clamped = Math.max(0, Math.min(DEV_ACCOUNTS.length - 1, index));
      const acc = DEV_ACCOUNTS[clamped]!;
      const { client } = get();
      set({ walletKind: 'dev', devAccountIndex: clamped, address: acc.address });

      if (client instanceof ChainClient) {
        const dev = createDevSigner(clamped, client.provider);
        client.setSigner(dev.signer);
        set({ networkName: `Hardhat ${client.deployment.chainId}` });
      } else if (client) {
        client.setActiveAccount(acc.address);
        set({ networkName: 'Mock Simulation' });
      }

      await get().refreshUserState();
    },

    connectMetaMaskWallet: async () => {
      const { mode, client, deployment } = get();
      if (mode === 'mock') {
        pushToast({
          kind: 'info',
          title: 'MetaMask requires Chain mode',
          detail: 'Switch to Chain mode in Settings once your Hardhat node & contract are running.',
        });
        return;
      }
      try {
        const mm = await connectMetaMask(deployment.chainId, deployment.rpcUrl);
        if (client instanceof ChainClient) {
          client.setSigner(mm.signer);
        }
        set({
          walletKind: 'metamask',
          address: mm.address,
          networkName: `MetaMask (${deployment.chainId})`,
        });
        await get().refreshUserState();
        pushToast({
          kind: 'success',
          title: 'MetaMask connected',
          detail: `${mm.address.slice(0, 6)}…${mm.address.slice(-4)}`,
        });
      } catch (err) {
        pushToast({
          kind: 'error',
          title: 'MetaMask connection failed',
          detail: err instanceof Error ? err.message : 'Unable to connect MetaMask',
        });
      }
    },

    refreshUserState: async () => {
      const { client, address, slots } = get();
      if (!client) return;
      try {
        const [balance, posEntries] = await Promise.all([
          client.getBalance(address),
          Promise.all(
            slots.map(async (slot) => {
              const [votes, locked, ref] = await Promise.all([
                client.votesOf(slot.id, address),
                client.lockedOf(slot.id, address),
                client.refundable(slot.id, address),
              ]);
              return [slot.id.toString(), { votes, locked, refundable: ref }] as const;
            }),
          ),
        ]);
        set({
          balance,
          positions: Object.fromEntries(posEntries),
        });
      } catch (err) {
        console.error('Error refreshing user positions:', err);
      }
    },

    setSelectedResourceId: (id) => set({ selectedResourceId: id }),
    setSelectedSlotId: (id) => set({ selectedSlotId: id }),

    dismissToast: (id) =>
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

    pushToast,

    clearSettlementFx: (id) =>
      set((s) => (s.settlementFx?.id === id ? { settlementFx: null } : {})),

    runTx: async (txKey, label, action, options) => {
      const { client } = get();
      if (!client) return false;

      let pendingToastId = '';
      set((s) => ({
        txStatuses: {
          ...s.txStatuses,
          [txKey]: { phase: 'pending', updatedAt: Date.now() },
        },
      }));

      pendingToastId = pushToast({
        kind: 'pending',
        title: `${label} pending…`,
        detail: 'Waiting for confirmation',
      });

      try {
        const receipt = await action(client, {
          onSubmitted: (txHash) => {
            set((s) => ({
              txStatuses: {
                ...s.txStatuses,
                [txKey]: { phase: 'pending', txHash, updatedAt: Date.now() },
              },
              toasts: s.toasts.map((t) =>
                t.id === pendingToastId ? { ...t, txHash } : t,
              ),
            }));
          },
        });

        get().dismissToast(pendingToastId);
        set((s) => ({
          txStatuses: {
            ...s.txStatuses,
            [txKey]: { phase: 'success', txHash: receipt.hash, updatedAt: Date.now() },
          },
          pulsedSlotId: options?.affectedSlotId ?? s.pulsedSlotId,
        }));

        if (options?.affectedSlotId) {
          window.setTimeout(() => {
            set((s) =>
              s.pulsedSlotId === options.affectedSlotId ? { pulsedSlotId: null } : {},
            );
          }, 900);
        }

        pushToast({
          kind: 'success',
          title: `${label} confirmed`,
          txHash: receipt.hash,
        });

        window.setTimeout(() => {
          set((s) => {
            const cur = s.txStatuses[txKey];
            if (cur?.phase === 'success') {
              return {
                txStatuses: {
                  ...s.txStatuses,
                  [txKey]: { phase: 'idle', updatedAt: Date.now() },
                },
              };
            }
            return {};
          });
        }, 1400);

        return true;
      } catch (err) {
        get().dismissToast(pendingToastId);
        const decoded = client.decodeError(err);
        console.error(`Tx [${label}] failed:`, err);

        set((s) => ({
          txStatuses: {
            ...s.txStatuses,
            [txKey]: { phase: 'failure', error: decoded, updatedAt: Date.now() },
          },
        }));

        pushToast({
          kind: 'error',
          title: `${label} failed`,
          detail: decoded,
        });
        return false;
      }
    },
  };
});
