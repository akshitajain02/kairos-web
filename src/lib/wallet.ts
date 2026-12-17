import { BrowserProvider, JsonRpcProvider, NonceManager, Signer, Wallet } from 'ethers';

export type WalletKind = 'dev' | 'metamask';

export interface DevAccountInfo {
  index: number;
  label: string;
  privateKey: string;
  address: string;
}

/**
 * PUBLIC Hardhat test accounts only (never real keys).
 */
export const DEV_ACCOUNTS: readonly DevAccountInfo[] = [
  {
    index: 0,
    label: 'Steward (Asha)',
    privateKey: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
    address: new Wallet('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80').address,
  },
  {
    index: 1,
    label: 'Ravi',
    privateKey: '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
    address: new Wallet('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d').address,
  },
  {
    index: 2,
    label: 'Meera',
    privateKey: '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a',
    address: new Wallet('0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a').address,
  },
];

export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] | Record<string, unknown> }): Promise<unknown>;
  on?(event: string, listener: (...args: unknown[]) => void): void;
  removeListener?(event: string, listener: (...args: unknown[]) => void): void;
}

export function getInjectedEthereum(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { ethereum?: Eip1193Provider };
  return w.ethereum ?? null;
}

export function createDevSigner(
  accountIndex: number,
  provider: JsonRpcProvider,
): { signer: Signer; address: string } {
  const account = DEV_ACCOUNTS[accountIndex] ?? DEV_ACCOUNTS[0]!;
  const wallet = new Wallet(account.privateKey, provider);
  const managed = new NonceManager(wallet);
  return { signer: managed, address: wallet.address };
}

export async function connectMetaMask(
  targetChainId = 31337,
  rpcUrl = 'http://127.0.0.1:8545',
): Promise<{ signer: Signer; address: string; browserProvider: BrowserProvider }> {
  const ethereum = getInjectedEthereum();
  if (!ethereum) {
    throw new Error('MetaMask (window.ethereum) not detected in this browser');
  }

  const hexChainId = `0x${targetChainId.toString(16)}`;
  const browserProvider = new BrowserProvider(ethereum);

  await browserProvider.send('eth_requestAccounts', []);

  const network = await browserProvider.getNetwork();
  if (Number(network.chainId) !== targetChainId) {
    try {
      await ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: hexChainId }],
      });
    } catch (switchErr: unknown) {
      const code = (switchErr as { code?: number })?.code;
      if (code === 4902) {
        await ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: hexChainId,
              chainName: 'Hardhat Localhost 31337',
              nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
              rpcUrls: [rpcUrl],
            },
          ],
        });
      } else {
        throw switchErr;
      }
    }
  }

  const refreshedProvider = new BrowserProvider(ethereum);
  const signer = await refreshedProvider.getSigner();
  const address = await signer.getAddress();
  return { signer, address, browserProvider: refreshedProvider };
}
