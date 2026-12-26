import { RailgunWallet } from '@railgun-community/engine';
import { Chain } from '@railgun-community/shared-models';
import { EphemeralAccount } from './ephemeral-account';
export declare class EphemeralKeyManager {
    private railgunWallet;
    private encryptionKey;
    private mnemonicPassword?;
    constructor(railgunWallet: RailgunWallet, encryptionKey: string, mnemonicPassword?: string);
    getAccount(chainId: bigint, index: number): Promise<EphemeralAccount>;
    getCurrentAccount(chainId: bigint): Promise<EphemeralAccount>;
    getNextAccount(chainId: bigint): Promise<EphemeralAccount>;
    scanHistoryForEphemeralIndex(chain: Chain, scanLimit?: number): Promise<number>;
}
