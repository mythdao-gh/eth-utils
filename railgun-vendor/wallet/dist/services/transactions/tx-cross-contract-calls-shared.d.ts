import { RailgunNFTAmount, RailgunNFTAmountRecipient } from '@railgun-community/shared-models';
import { NFTTokenData, RelayAdaptShieldNFTRecipient } from '@railgun-community/engine';
export declare const createNFTTokenDataFromRailgunNFTAmount: (nftAmount: RailgunNFTAmount) => NFTTokenData;
export declare const createRelayAdaptShieldNFTRecipients: (relayAdaptShieldNFTRecipients: RailgunNFTAmountRecipient[]) => RelayAdaptShieldNFTRecipient[];
