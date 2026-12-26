import { HDNodeWallet } from 'ethers';
export declare const getEphemeralWalletBasePath: (railgunIndex: number, chainId: bigint) => string;
export declare const getEphemeralWalletPathSuffix: (index: number) => string;
export declare const deriveEphemeralWalletFromPathSuffix: (mnemonic: string, basePath: string, pathSuffix: string, mnemonicPassword?: string) => HDNodeWallet;
/**
 * Derives an ephemeral wallet for RelayAdapt7702 transactions.
 * Uses path: m/44'/60'/0'/7702'/railgunIndex'/chainId'/index'
 * @param mnemonic - User's mnemonic
 * @param railgunIndex - Base RAILGUN wallet derivation index
 * @param chainId - Chain ID for the ephemeral key
 * @param index - Index for the ephemeral key (nonce)
 * @param mnemonicPassword - BIP-39 mnemonic password, if the wallet uses one
 * @returns HDNodeWallet
 */
export declare const deriveEphemeralWallet: (mnemonic: string, railgunIndex: number, chainId: bigint, index: number, mnemonicPassword?: string) => HDNodeWallet;
