# Kairos Web Frontend

Kairos is a quadratic second-price resource allocation interface for shared workshop instruments (lab GPUs, 3D printers, acoustic rooms). All protocol rules live in the smart contract; this `web/` workspace provides both a live **ChainClient** (`ethers` v6) and an in-memory **MockClient** simulation sharing the same `KairosClient` interface.

## 1. Quick Start (Offline-Ready)

```bash
cd web
npm install
npm run dev
```

All fonts (`@fontsource/fraunces`, `@fontsource/inter`, `@fontsource/jetbrains-mono`), icons, and animation libraries are bundled locally. No external CDN or network requests leave `localhost`.

Additional scripts:
- `npm run typecheck` — strict TypeScript check (`tsc --noEmit`)
- `npm run lint` — ESLint check (`--max-warnings 0`)
- `npm run test` — Vitest unit tests (`costs.test.ts`)
- `npm run build` — production bundle (`tsc -b && vite build`)

## 2. `deployment.json` Format & Location

The app reads contract connection details at startup from:

```
web/src/contracts/deployment.json
```

Expected JSON shape (produced by your Hardhat deploy script):

```json
{
  "chainId": 31337,
  "rpcUrl": "http://127.0.0.1:8545",
  "address": "0xYourDeployedKairosAddress",
  "abi": [ ... ]
}
```

The committed placeholder uses `0x0000000000000000000000000000000000000000` and `"abi": []`. At startup, Kairos treats the zero address or an empty ABI as "not deployed" and starts in **Mock** mode with an explanatory toast.

## 3. Switching Between Mock and Chain Mode

- **Automatic startup:** If `deployment.json` has a non-zero address, non-empty ABI, and the RPC responds within 2 seconds with contract bytecode at `address`, Kairos defaults to **Chain** mode. Otherwise it starts in **Mock** mode and displays a persistent `DEMO DATA (mock)` badge in the header.
- **Manual switch:** Click the gear icon in the top-right header to toggle between **Mock Simulation** and **Hardhat Chain**. Switching to Chain validates `deployment.json` and the local RPC before connecting.

## 4. Wallet Modes: Dev Wallet vs MetaMask

### Why Dev Wallet is the safer demo path
- **Dev Wallet (default)** uses the three public Hardhat #0/#1/#2 test keys (`Steward (Asha)`, `Ravi`, `Meera`) via `ethers.Wallet` + `NonceManager` directly against `http://127.0.0.1:8545`.
- Switching accounts is instant, requires no browser extension popups or nonce resets across node restarts, and keeps your real browser wallet completely isolated from test keys.
- **Never** import or use real private keys.

### Adding the Local Hardhat Network to MetaMask
If you choose **Connect MetaMask (Browser)** in the wallet menu while in Chain mode, Kairos attempts `wallet_switchEthereumChain` / `wallet_addEthereumChain` automatically. To add it manually in MetaMask:

1. Open **Settings → Networks → Add a network manually**.
2. **Network Name:** `Hardhat Localhost 31337`
3. **New RPC URL:** `http://127.0.0.1:8545`
4. **Chain ID:** `31337`
5. **Currency Symbol:** `ETH`

## 5. Resetting After Restarting the Local Node

When you restart `npx hardhat node` and redeploy your contract:
1. Update `web/src/contracts/deployment.json` with the new contract `address` and `abi`.
2. Kairos polls the block height every 1 second. If the chain ID changes or the latest block number goes backwards, Kairos automatically clears its Zustand store, reloads `deployment.json`, shows a toast notification, and re-syncs from the new node.
3. If using MetaMask after a node restart, clear MetaMask's activity/nonce cache (**Settings → Advanced → Clear activity tab data**) to prevent stale nonce errors. Dev Wallet handles resets automatically.

## 6. Real Chain Data vs Simulated UI / Mocks

### Real chain data (in Chain mode)
All reads and writes come strictly from the deployed contract via `ChainClient`:
- Constants & clock: `UNIT()`, `MAX_VOTES()`, `currentTime()`, `demoMode()`, `demoOffset()`, `owner()`
- Resources & slots: `resourceCount()`, `slotCount()`, `getResource(id)`, `getSlot(id)`, `commons(resourceId)`
- User positions: `votesOf(slotId, user)`, `lockedOf(slotId, user)`, `refundable(slotId, user)`, ETH balance via `provider.getBalance`
- Writes: `createResource`, `openSlot`, `placeBid`, `closeBidding`, `claimRefund`, `checkIn`, `markNoShow`, `withdrawCommons`, `setDemoOffset`
- Events & live updates: `contract.on` + 1s `getLogs` block polling, reloading only affected slots/resources

### Simulated / UI-only elements
- **Mock mode (`MockClient`):** In-memory simulation of the exact contract rules seeded with 3 resources, 10 slots across all 5 states, and 3 Hardhat test accounts (marked by the persistent `DEMO DATA (mock)` badge).
- **Local clock tick:** Between 5-second `currentTime()` contract polls, the displayed countdown ticks 1 second locally so timers stay smooth without spamming RPC calls.
- **Visual affordances:** Time Lens pointer cursor overlay, Bid Tide liquid spring/hue derived from bidder address, TiltCard perspective, MagneticButton pull, and coin settlement animations are purely client-side visual feedback.
