import { HDNodeWallet } from 'ethers';
export declare class EphemeralAccount {
    private wallet;
    constructor(wallet: HDNodeWallet);
    get address(): string;
    get signer(): HDNodeWallet;
}
