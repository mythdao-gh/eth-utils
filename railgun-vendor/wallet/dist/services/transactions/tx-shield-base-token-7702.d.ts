import { NetworkName, TXIDVersion } from '@railgun-community/shared-models';
import { RelayAdapt7702, ShieldRequestStruct } from '@railgun-community/engine';
import { ContractTransaction } from 'ethers';
import { EphemeralAccount } from '../railgun/wallets/ephemeral-account';
export declare const createShieldBaseTokenActionData7702: (txidVersion: TXIDVersion, shieldRequest: ShieldRequestStruct, ephemeralAddress: string) => RelayAdapt7702.ActionDataStruct;
export declare const createShieldBaseTokenTransaction7702: (txidVersion: TXIDVersion, networkName: NetworkName, shieldRequest: ShieldRequestStruct, ephemeralAccount: EphemeralAccount) => Promise<ContractTransaction>;
