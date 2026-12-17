import bundledDeployment from '../contracts/deployment.json';
import { ZERO_ADDRESS } from './costs';

export interface DeploymentConfig {
  chainId: number;
  rpcUrl: string;
  address: string;
  abi: readonly unknown[];
}

export function isDeploymentValid(dep: DeploymentConfig | null | undefined): boolean {
  if (!dep) return false;
  if (!dep.rpcUrl || typeof dep.chainId !== 'number') return false;
  if (!dep.address || dep.address.toLowerCase() === ZERO_ADDRESS.toLowerCase()) return false;
  if (!Array.isArray(dep.abi) || dep.abi.length === 0) return false;
  return true;
}

export function getBundledDeployment(): DeploymentConfig {
  return bundledDeployment as DeploymentConfig;
}

/**
 * Reload deployment.json dynamically in dev mode (or fall back to bundled import).
 * Only fetches from localhost origin; never touches external network.
 */
export async function loadDeployment(): Promise<DeploymentConfig> {
  try {
    const res = await fetch(`/src/contracts/deployment.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const json = (await res.json()) as DeploymentConfig;
      if (json && typeof json.chainId === 'number' && typeof json.rpcUrl === 'string') {
        return json;
      }
    }
  } catch {
    // Expected in production builds where /src/... is not served as raw JSON
  }
  return getBundledDeployment();
}
