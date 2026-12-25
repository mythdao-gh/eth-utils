import { Authorization } from 'ethers';
import type { RelayAdapt7702HookedSigner } from './relay-adapt-7702-signer';
/**
 * Signs an EIP-7702 Authorization Tuple using ethers native methods.
 * @param signer - The ephemeral key signer
 * @param contractAddress - The address to delegate to (RelayAdapt7702)
 * @param chainId - Chain ID (optional - will be auto-populated if not provided)
 * @param nonce - Nonce (optional - will be auto-populated if not provided)
 * @returns Authorization
 */
export declare const signEIP7702Authorization: (signer: RelayAdapt7702HookedSigner, contractAddress: string, chainId?: bigint, nonce?: number) => Promise<Authorization>;
