import { HDNodeWallet } from 'ethers';
import { Chain } from '../models/engine-types';
import { RailgunWallet } from './railgun-wallet';
export declare class EphemeralKeyManager {
    private railgunWallet;
    private encryptionKey;
    private mnemonicPassword?;
    constructor(railgunWallet: RailgunWallet, encryptionKey: string, mnemonicPassword?: string);
    getWallet(chainId: bigint, index: number): Promise<HDNodeWallet>;
    getCurrentWallet(chainId: bigint): Promise<HDNodeWallet>;
    getNextWallet(chainId: bigint): Promise<HDNodeWallet>;
    scanHistoryForEphemeralIndex(chain: Chain, scanLimit?: number): Promise<number>;
}
