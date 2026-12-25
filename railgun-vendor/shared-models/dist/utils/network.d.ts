import { Network, NetworkName } from '../models/network-config';
import { Chain } from '../models/response-types';
import type { Optional } from '../types/global';
export declare const networkForChain: (chain: Chain) => Optional<Network>;
export declare const isHistoricalRelayAdaptContractAddress: (networkName: NetworkName, address: string) => boolean;
export declare const isHistoricalRelayAdapt7702ContractAddress: (networkName: NetworkName, address: string) => boolean;
