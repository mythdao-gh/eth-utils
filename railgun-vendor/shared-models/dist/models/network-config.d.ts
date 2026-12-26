import { Chain, EVMGasType } from './response-types';
import type { Optional } from '../types/global';
/**
 * DO NOT CHANGE THESE ENUM STRINGS.
 */
export declare enum NetworkName {
    Ethereum = "Ethereum",
    BNBChain = "BNB_Chain",
    Polygon = "Polygon",
    Arbitrum = "Arbitrum",
    Base = "Base",
    EthereumSepolia = "Ethereum_Sepolia",
    PolygonAmoy = "Polygon_Amoy",
    Hardhat = "Hardhat",
    EthereumRopsten_DEPRECATED = "Ethereum_Ropsten",
    EthereumGoerli_DEPRECATED = "Ethereum_Goerli",
    ArbitrumGoerli_DEPRECATED = "Arbitrum_Goerli",
    PolygonMumbai_DEPRECATED = "Polygon_Mumbai"
}
export type FeesSerialized = {
    shieldFeeV2: string;
    unshieldFeeV2: string;
    shieldFeeV3: Optional<string>;
    unshieldFeeV3: Optional<string>;
};
type BaseToken = {
    symbol: string;
    wrappedSymbol: string;
    wrappedAddress: string;
    decimals: number;
};
type POISettings = {
    launchBlock: number;
    launchTimestamp: number;
};
export type Network = {
    chain: Chain;
    name: NetworkName;
    publicName: string;
    shortPublicName: string;
    coingeckoId: string;
    baseToken: BaseToken;
    proxyContract: string;
    relayAdaptContract: string;
    relayAdaptHistory: string[];
    supports7702: boolean;
    relayAdapt7702Contract: string;
    relayAdapt7702SupportsExecuteNonce: boolean;
    relayAdapt7702History: string[];
    railgunRegistryContract: string;
    deploymentBlock: number;
    poseidonMerkleAccumulatorV3Contract: string;
    poseidonMerkleVerifierV3Contract: string;
    tokenVaultV3Contract: string;
    deploymentBlockPoseidonMerkleAccumulatorV3: number;
    isDevOnlyNetwork?: boolean;
    isTestnet?: boolean;
    defaultEVMGasType: EVMGasType;
    supportsV3: boolean;
    deprecated?: boolean;
    poi?: POISettings;
};
export declare const RailgunProxyContract: Record<NetworkName, string>;
export declare const RelayAdaptContract: Record<NetworkName, string>;
export declare const RailgunProxyDeploymentBlock: Record<NetworkName, number>;
export declare const BaseTokenWrappedAddress: Record<NetworkName, string>;
export declare const RailgunPoseidonMerkleAccumulatorV3Contract: Record<NetworkName, string>;
export declare const RailgunPoseidonMerkleVerifierV3Contract: Record<NetworkName, string>;
export declare const RailgunTokenVaultV3Contract: Record<NetworkName, string>;
export declare const RailgunPoseidonMerkleAccumulatorV3DeploymentBlock: Record<NetworkName, number>;
export declare const RailgunRegistryContract: Record<NetworkName, string>;
export declare const RelayAdapt7702Contract: Record<NetworkName, string>;
export declare const RelayAdapt7702SupportsExecuteNonce: Record<NetworkName, boolean>;
export declare const NETWORK_CONFIG: Record<NetworkName, Network>;
export {};
