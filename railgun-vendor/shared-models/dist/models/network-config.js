"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NETWORK_CONFIG = exports.RelayAdapt7702SupportsExecuteNonce = exports.RelayAdapt7702Contract = exports.RailgunRegistryContract = exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock = exports.RailgunTokenVaultV3Contract = exports.RailgunPoseidonMerkleVerifierV3Contract = exports.RailgunPoseidonMerkleAccumulatorV3Contract = exports.BaseTokenWrappedAddress = exports.RailgunProxyDeploymentBlock = exports.RelayAdaptContract = exports.RailgunProxyContract = exports.NetworkName = void 0;
const response_types_1 = require("./response-types");
/**
 * DO NOT CHANGE THESE ENUM STRINGS.
 */
var NetworkName;
(function (NetworkName) {
    // Mainnets
    NetworkName["Ethereum"] = "Ethereum";
    NetworkName["BNBChain"] = "BNB_Chain";
    NetworkName["Polygon"] = "Polygon";
    NetworkName["Arbitrum"] = "Arbitrum";
    NetworkName["Base"] = "Base";
    // Testnets
    NetworkName["EthereumSepolia"] = "Ethereum_Sepolia";
    NetworkName["PolygonAmoy"] = "Polygon_Amoy";
    // Dev only
    NetworkName["Hardhat"] = "Hardhat";
    // Deprecated
    NetworkName["EthereumRopsten_DEPRECATED"] = "Ethereum_Ropsten";
    NetworkName["EthereumGoerli_DEPRECATED"] = "Ethereum_Goerli";
    NetworkName["ArbitrumGoerli_DEPRECATED"] = "Arbitrum_Goerli";
    NetworkName["PolygonMumbai_DEPRECATED"] = "Polygon_Mumbai";
})(NetworkName || (exports.NetworkName = NetworkName = {}));
exports.RailgunProxyContract = {
    // Main nets
    [NetworkName.Ethereum]: '0xfa7093cdd9ee6932b4eb2c9e1cde7ce00b1fa4b9',
    [NetworkName.BNBChain]: '0x590162bf4b50f6576a459b75309ee21d92178a10',
    [NetworkName.Polygon]: '0x19b620929f97b7b990801496c3b361ca5def8c71',
    [NetworkName.Arbitrum]: '0xFA7093CDD9EE6932B4eb2c9e1cde7CE00B1FA4b9',
    [NetworkName.Base]: '0x0047d1F97674614189E80566575FB615788AcF25',
    // Test nets
    [NetworkName.EthereumSepolia]: '0xeCFCf3b4eC647c4Ca6D49108b311b7a7C9543fea',
    [NetworkName.PolygonAmoy]: '0xD1aC80208735C7f963Da560C42d6BD82A8b175B5',
    // Dev only
    [NetworkName.Hardhat]: '0x610178dA211FEF7D417bC0e6FeD39F05609AD788',
    // Deprecated
    [NetworkName.EthereumRopsten_DEPRECATED]: '',
    [NetworkName.EthereumGoerli_DEPRECATED]: '',
    [NetworkName.ArbitrumGoerli_DEPRECATED]: '',
    [NetworkName.PolygonMumbai_DEPRECATED]: '',
};
exports.RelayAdaptContract = {
    // Main nets
    [NetworkName.Ethereum]: '0xAc9f360Ae85469B27aEDdEaFC579Ef2d052aD405',
    [NetworkName.BNBChain]: '0xF82d00fC51F730F42A00F85E74895a2849ffF2Dd',
    [NetworkName.Polygon]: '0xF82d00fC51F730F42A00F85E74895a2849ffF2Dd',
    [NetworkName.Arbitrum]: '0xB4F2d77bD12c6b548Ae398244d7FAD4ABCE4D89b',
    [NetworkName.Base]: '',
    // Test nets
    [NetworkName.EthereumSepolia]: '0x7e3d929EbD5bDC84d02Bd3205c777578f33A214D',
    [NetworkName.PolygonAmoy]: '0xc340f7E17A42154674d6B50190386C9a2982D12E',
    // Dev only
    [NetworkName.Hardhat]: '0xfaAddC93baf78e89DCf37bA67943E1bE8F37Bb8c',
    // Deprecated
    [NetworkName.EthereumRopsten_DEPRECATED]: '',
    [NetworkName.EthereumGoerli_DEPRECATED]: '',
    [NetworkName.ArbitrumGoerli_DEPRECATED]: '',
    [NetworkName.PolygonMumbai_DEPRECATED]: '',
};
exports.RailgunProxyDeploymentBlock = {
    // Main nets
    [NetworkName.Ethereum]: 14737691,
    [NetworkName.BNBChain]: 17633701,
    [NetworkName.Polygon]: 28083766,
    [NetworkName.Arbitrum]: 56109834,
    [NetworkName.Base]: 50224711,
    // Test nets
    [NetworkName.EthereumSepolia]: 5784866,
    [NetworkName.PolygonAmoy]: 6666136,
    // Dev only
    [NetworkName.Hardhat]: 0,
    // Deprecated
    [NetworkName.EthereumRopsten_DEPRECATED]: 12226000,
    [NetworkName.EthereumGoerli_DEPRECATED]: 7795991,
    [NetworkName.ArbitrumGoerli_DEPRECATED]: 2611949,
    [NetworkName.PolygonMumbai_DEPRECATED]: 28697343,
};
exports.BaseTokenWrappedAddress = {
    // Main nets
    [NetworkName.Ethereum]: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
    [NetworkName.BNBChain]: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c',
    [NetworkName.Polygon]: '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270',
    [NetworkName.Arbitrum]: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1',
    [NetworkName.Base]: '0x4200000000000000000000000000000000000006',
    // Test nets
    [NetworkName.EthereumSepolia]: '0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14',
    [NetworkName.PolygonAmoy]: '0x21d4Ec3C9a2408C5535ecc26a09d94dC7B7f5c10',
    // Dev only
    [NetworkName.Hardhat]: '0xA7c59f010700930003b33aB25a7a0679C860f29c',
    // Deprecated
    [NetworkName.EthereumRopsten_DEPRECATED]: '0xc778417e063141139fce010982780140aa0cd5ab',
    [NetworkName.EthereumGoerli_DEPRECATED]: '0xb4fbf271143f4fbf7b91a5ded31805e42b2208d6',
    [NetworkName.ArbitrumGoerli_DEPRECATED]: '0xe39Ab88f8A4777030A534146A9Ca3B52bd5D43A3',
    [NetworkName.PolygonMumbai_DEPRECATED]: '0x9c3C9283D3e44854697Cd22D3Faa240Cfb032889', // (Mumbai) WMATIC
};
exports.RailgunPoseidonMerkleAccumulatorV3Contract = {
    // Main nets
    [NetworkName.Ethereum]: '',
    [NetworkName.BNBChain]: '',
    [NetworkName.Polygon]: '',
    [NetworkName.Arbitrum]: '',
    [NetworkName.Base]: '',
    // Test nets
    [NetworkName.EthereumSepolia]: '',
    [NetworkName.PolygonAmoy]: '',
    // Dev only
    [NetworkName.Hardhat]: '0x2B0d36FACD61B71CC05ab8F3D2355ec3631C0dd5',
    // Deprecated
    [NetworkName.EthereumRopsten_DEPRECATED]: '',
    [NetworkName.EthereumGoerli_DEPRECATED]: '',
    [NetworkName.ArbitrumGoerli_DEPRECATED]: '',
    [NetworkName.PolygonMumbai_DEPRECATED]: '',
};
exports.RailgunPoseidonMerkleVerifierV3Contract = {
    // Main nets
    [NetworkName.Ethereum]: '',
    [NetworkName.BNBChain]: '',
    [NetworkName.Polygon]: '',
    [NetworkName.Arbitrum]: '',
    [NetworkName.Base]: '',
    // Test nets
    [NetworkName.EthereumSepolia]: '',
    [NetworkName.PolygonAmoy]: '',
    // Dev only
    [NetworkName.Hardhat]: '0xfbC22278A96299D91d41C453234d97b4F5Eb9B2d',
    // Deprecated
    [NetworkName.EthereumRopsten_DEPRECATED]: '',
    [NetworkName.EthereumGoerli_DEPRECATED]: '',
    [NetworkName.ArbitrumGoerli_DEPRECATED]: '',
    [NetworkName.PolygonMumbai_DEPRECATED]: '',
};
exports.RailgunTokenVaultV3Contract = {
    // Main nets
    [NetworkName.Ethereum]: '',
    [NetworkName.BNBChain]: '',
    [NetworkName.Polygon]: '',
    [NetworkName.Arbitrum]: '',
    [NetworkName.Base]: '',
    // Test nets
    [NetworkName.EthereumSepolia]: '',
    [NetworkName.PolygonAmoy]: '',
    // Dev only
    [NetworkName.Hardhat]: '0xD84379CEae14AA33C123Af12424A37803F885889',
    // Deprecated
    [NetworkName.EthereumRopsten_DEPRECATED]: '',
    [NetworkName.EthereumGoerli_DEPRECATED]: '',
    [NetworkName.ArbitrumGoerli_DEPRECATED]: '',
    [NetworkName.PolygonMumbai_DEPRECATED]: '',
};
exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock = {
    // Main nets
    [NetworkName.Ethereum]: 0,
    [NetworkName.BNBChain]: 0,
    [NetworkName.Polygon]: 0,
    [NetworkName.Arbitrum]: 0,
    [NetworkName.Base]: 0,
    // Test nets
    [NetworkName.EthereumSepolia]: 0,
    [NetworkName.PolygonAmoy]: 0,
    // Dev only
    [NetworkName.Hardhat]: 0,
    // Deprecated
    [NetworkName.EthereumGoerli_DEPRECATED]: 0,
    [NetworkName.ArbitrumGoerli_DEPRECATED]: 0,
    [NetworkName.EthereumRopsten_DEPRECATED]: 0,
    [NetworkName.PolygonMumbai_DEPRECATED]: 0,
};
// MAINNET_RAILGUN_REGISTRY_ADDRESS=0x6fa84bc1587cc90978dc9535d4d38dc74fa4b522
// MAINNET_RELAY_ADAPT_ADDRESS=0x2df3d82c06339387a4532c685daaf39a218cf56e
// BINANCE_RAILGUN_REGISTRY_ADDRESS=0xD2014c99566d9e932e3Cfa7aCe840FC570e0fD5f
// BINANCE_RELAY_ADAPT_ADDRESS=0x6fA84Bc1587CC90978dC9535d4d38DC74fa4b522
// POLYGON_RAILGUN_REGISTRY_ADDRESS=0xD2014c99566d9e932e3Cfa7aCe840FC570e0fD5f
// POLYGON_RELAY_ADAPT_ADDRESS=0x6fA84Bc1587CC90978dC9535d4d38DC74fa4b522
// ARBITRUM_RAILGUN_REGISTRY_ADDRESS=0xD2014c99566d9e932e3Cfa7aCe840FC570e0fD5f
// ARBITRUM_RELAY_ADAPT_ADDRESS=0x6fA84Bc1587CC90978dC9535d4d38DC74fa4b522
exports.RailgunRegistryContract = {
    // Main nets
    [NetworkName.Ethereum]: '0xF361d49b40E44CB23e6138B4cB32607322d9B595',
    [NetworkName.BNBChain]: '0xDdE5c5a39945803Aa45f738688b319cFB172738c',
    [NetworkName.Polygon]: '0xDdE5c5a39945803Aa45f738688b319cFB172738c',
    [NetworkName.Arbitrum]: '0xDdE5c5a39945803Aa45f738688b319cFB172738c',
    [NetworkName.Base]: '0xFe276aD6a9Be967292D7fcb74E5510a1A6796bFb',
    // Test nets
    [NetworkName.EthereumSepolia]: '0xb0FBBC5ba90ef3e565f162f8873F0dFF85dC9A0e',
    [NetworkName.PolygonAmoy]: '',
    // Dev only
    [NetworkName.Hardhat]: '0x3155755b79aA083bd953911C92705B7aA82a18F9',
    // Deprecated
    [NetworkName.EthereumRopsten_DEPRECATED]: '',
    [NetworkName.EthereumGoerli_DEPRECATED]: '',
    [NetworkName.ArbitrumGoerli_DEPRECATED]: '',
    [NetworkName.PolygonMumbai_DEPRECATED]: '',
};
exports.RelayAdapt7702Contract = {
    // Main nets
    [NetworkName.Ethereum]: '0x1F74b4339990Db761bC0168F20D294A3a141497e',
    [NetworkName.BNBChain]: '0xa2BFd382c54bb33DF6A13f21acd8770dc1e67D4D',
    [NetworkName.Polygon]: '0xa2BFd382c54bb33DF6A13f21acd8770dc1e67D4D',
    [NetworkName.Arbitrum]: '0xa2BFd382c54bb33DF6A13f21acd8770dc1e67D4D',
    [NetworkName.Base]: '0xAcBC3De27E7d9750a7F26b2eCCE9c89C24Cc8691',
    // Test nets
    [NetworkName.EthereumSepolia]: '0x05ae73c5925d843864ae6F261f3175De2ebCd963',
    [NetworkName.PolygonAmoy]: '',
    // Dev only
    [NetworkName.Hardhat]: '0x5bf5b11053e734690269C6B9D438F8C9d48F528A',
    // Deprecated
    [NetworkName.EthereumRopsten_DEPRECATED]: '',
    [NetworkName.EthereumGoerli_DEPRECATED]: '',
    [NetworkName.ArbitrumGoerli_DEPRECATED]: '',
    [NetworkName.PolygonMumbai_DEPRECATED]: '',
};
exports.RelayAdapt7702SupportsExecuteNonce = {
    // Main nets
    [NetworkName.Ethereum]: true,
    [NetworkName.BNBChain]: true,
    [NetworkName.Polygon]: true,
    [NetworkName.Arbitrum]: true,
    [NetworkName.Base]: true,
    // Test nets
    // Sepolia now runs the same build as every other chain, whose only execute is
    // execute(..., uint256, bytes) (0x3e12cc2e). The superseded adapt at
    // 0x2df3D82C06339387A4532C685daaF39A218Cf56E was the pre-execute-nonce deployment,
    // exposing only the 3-argument form (0xc61e6b9d).
    [NetworkName.EthereumSepolia]: true,
    [NetworkName.PolygonAmoy]: false,
    // Dev only
    [NetworkName.Hardhat]: true,
    // Deprecated
    [NetworkName.EthereumRopsten_DEPRECATED]: false,
    [NetworkName.EthereumGoerli_DEPRECATED]: false,
    [NetworkName.ArbitrumGoerli_DEPRECATED]: false,
    [NetworkName.PolygonMumbai_DEPRECATED]: false,
};
exports.NETWORK_CONFIG = {
    [NetworkName.Ethereum]: {
        chain: {
            type: response_types_1.ChainType.EVM,
            id: 1,
        },
        name: NetworkName.Ethereum,
        publicName: 'Ethereum',
        shortPublicName: 'Ethereum',
        coingeckoId: 'ethereum',
        baseToken: {
            symbol: 'ETH',
            wrappedSymbol: 'WETH',
            wrappedAddress: exports.BaseTokenWrappedAddress[NetworkName.Ethereum],
            decimals: 18,
        },
        proxyContract: exports.RailgunProxyContract[NetworkName.Ethereum],
        relayAdaptContract: exports.RelayAdaptContract[NetworkName.Ethereum],
        relayAdaptHistory: [
            '0x22af4EDBeA3De885dDa8f0a0653E6209e44e5B84',
            '0xc3f2C8F9d5F0705De706b1302B7a039e1e11aC88',
            '0x4025ee6512DBbda97049Bcf5AA5D38C54aF6bE8a',
            '0xAc9f360Ae85469B27aEDdEaFC579Ef2d052aD405', // Upgrade Jul 2025
        ],
        supports7702: true,
        relayAdapt7702Contract: exports.RelayAdapt7702Contract[NetworkName.Ethereum],
        relayAdapt7702SupportsExecuteNonce: exports.RelayAdapt7702SupportsExecuteNonce[NetworkName.Ethereum],
        relayAdapt7702History: [
            '0x543acb4bb10512e57d689a101f0952b90bf1fa71',
            '0x2df3d82c06339387a4532c685daaf39a218cf56e',
            '0x05ae73c5925d843864ae6f261f3175de2ebcd963',
            exports.RelayAdapt7702Contract[NetworkName.Ethereum],
        ],
        railgunRegistryContract: exports.RailgunRegistryContract[NetworkName.Ethereum],
        deploymentBlock: exports.RailgunProxyDeploymentBlock[NetworkName.Ethereum],
        deploymentBlockPoseidonMerkleAccumulatorV3: exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock[NetworkName.Ethereum],
        poseidonMerkleAccumulatorV3Contract: exports.RailgunPoseidonMerkleAccumulatorV3Contract[NetworkName.Ethereum],
        poseidonMerkleVerifierV3Contract: exports.RailgunPoseidonMerkleVerifierV3Contract[NetworkName.Ethereum],
        tokenVaultV3Contract: exports.RailgunTokenVaultV3Contract[NetworkName.Ethereum],
        defaultEVMGasType: response_types_1.EVMGasType.Type2,
        poi: {
            launchBlock: 18514200,
            launchTimestamp: 1383760800, // Unix timestamp in seconds — Nov 06, 2023, 12:00pm ET
        },
        supportsV3: false,
    },
    [NetworkName.BNBChain]: {
        chain: {
            type: response_types_1.ChainType.EVM,
            id: 56,
        },
        name: NetworkName.BNBChain,
        publicName: 'BNB Smart Chain',
        shortPublicName: 'BSC',
        coingeckoId: 'binance-smart-chain',
        baseToken: {
            symbol: 'BNB',
            wrappedSymbol: 'WBNB',
            wrappedAddress: exports.BaseTokenWrappedAddress[NetworkName.BNBChain],
            decimals: 18,
        },
        proxyContract: exports.RailgunProxyContract[NetworkName.BNBChain],
        relayAdaptContract: exports.RelayAdaptContract[NetworkName.BNBChain],
        relayAdaptHistory: [
            '0x20d868C7F1Eb706C46641ADD2f849c5DBf4dB158',
            '0x25f795A8eC8aF7904aa403fF2Cc7205ce683BF52',
            '0x741936fb83DDf324636D3048b3E6bC800B8D9e12',
            '0xF82d00fC51F730F42A00F85E74895a2849ffF2Dd', // Upgrade Jul 2025
        ],
        supports7702: true,
        relayAdapt7702Contract: exports.RelayAdapt7702Contract[NetworkName.BNBChain],
        relayAdapt7702SupportsExecuteNonce: exports.RelayAdapt7702SupportsExecuteNonce[NetworkName.BNBChain],
        relayAdapt7702History: [
            '0x3e0dcDAd7097fF7AF7141fB1e7d8Fc84F58A15dA',
            '0x6fA84Bc1587CC90978dC9535d4d38DC74fa4b522',
            '0x48cf4b897f64D81212c1423D78a05E828d0cE19d',
            exports.RelayAdapt7702Contract[NetworkName.BNBChain],
        ],
        railgunRegistryContract: exports.RailgunRegistryContract[NetworkName.BNBChain],
        deploymentBlock: exports.RailgunProxyDeploymentBlock[NetworkName.BNBChain],
        defaultEVMGasType: response_types_1.EVMGasType.Type0,
        poi: {
            launchBlock: 39782450,
            launchTimestamp: 1718902222, // Unix timestamp in seconds — Jun-20-2024 04:50:22 PM +UTC
        },
        poseidonMerkleAccumulatorV3Contract: exports.RailgunPoseidonMerkleAccumulatorV3Contract[NetworkName.BNBChain],
        poseidonMerkleVerifierV3Contract: exports.RailgunPoseidonMerkleVerifierV3Contract[NetworkName.BNBChain],
        tokenVaultV3Contract: exports.RailgunTokenVaultV3Contract[NetworkName.BNBChain],
        deploymentBlockPoseidonMerkleAccumulatorV3: exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock[NetworkName.BNBChain],
        supportsV3: false,
    },
    [NetworkName.Polygon]: {
        chain: {
            type: response_types_1.ChainType.EVM,
            id: 137,
        },
        name: NetworkName.Polygon,
        publicName: 'Polygon',
        shortPublicName: 'Polygon',
        coingeckoId: 'polygon-pos',
        baseToken: {
            symbol: 'MATIC',
            wrappedSymbol: 'WMATIC',
            wrappedAddress: exports.BaseTokenWrappedAddress[NetworkName.Polygon],
            decimals: 18,
        },
        proxyContract: exports.RailgunProxyContract[NetworkName.Polygon],
        relayAdaptContract: exports.RelayAdaptContract[NetworkName.Polygon],
        relayAdaptHistory: [
            '0x30D8AD0339e2CF160620589f2DBa1765126A5fDC',
            '0x969eE9AC1E0B5F5Dd781f63A168C52b73062ff86',
            '0xc7FfA542736321A3dd69246d73987566a5486968',
            '0xF82d00fC51F730F42A00F85E74895a2849ffF2Dd', // Upgrade Jul 2025
        ],
        supports7702: true,
        relayAdapt7702Contract: exports.RelayAdapt7702Contract[NetworkName.Polygon],
        relayAdapt7702SupportsExecuteNonce: exports.RelayAdapt7702SupportsExecuteNonce[NetworkName.Polygon],
        relayAdapt7702History: [
            '0xd1436955AdE44aEa91631a1d7398C8e8CD17c2a1',
            '0x6fA84Bc1587CC90978dC9535d4d38DC74fa4b522',
            '0x48cf4b897f64D81212c1423D78a05E828d0cE19d',
            exports.RelayAdapt7702Contract[NetworkName.Polygon],
        ],
        railgunRegistryContract: exports.RailgunRegistryContract[NetworkName.Polygon],
        deploymentBlock: exports.RailgunProxyDeploymentBlock[NetworkName.Polygon],
        defaultEVMGasType: response_types_1.EVMGasType.Type2,
        poi: {
            launchBlock: 60907366,
            launchTimestamp: 0, //  Unpredictable
        },
        poseidonMerkleAccumulatorV3Contract: exports.RailgunPoseidonMerkleAccumulatorV3Contract[NetworkName.Polygon],
        poseidonMerkleVerifierV3Contract: exports.RailgunPoseidonMerkleVerifierV3Contract[NetworkName.Polygon],
        tokenVaultV3Contract: exports.RailgunTokenVaultV3Contract[NetworkName.Polygon],
        deploymentBlockPoseidonMerkleAccumulatorV3: exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock[NetworkName.Polygon],
        supportsV3: false,
    },
    [NetworkName.Arbitrum]: {
        chain: {
            type: response_types_1.ChainType.EVM,
            id: 42161,
        },
        name: NetworkName.Arbitrum,
        publicName: 'Arbitrum',
        shortPublicName: 'Arbitrum',
        coingeckoId: 'arbitrum-one',
        baseToken: {
            symbol: 'ETH',
            wrappedSymbol: 'WETH',
            wrappedAddress: exports.BaseTokenWrappedAddress[NetworkName.Arbitrum],
            decimals: 18,
        },
        proxyContract: exports.RailgunProxyContract[NetworkName.Arbitrum],
        relayAdaptContract: exports.RelayAdaptContract[NetworkName.Arbitrum],
        relayAdaptHistory: [
            '0x5aD95C537b002770a39dea342c4bb2b68B1497aA',
            '0xB4F2d77bD12c6b548Ae398244d7FAD4ABCE4D89b', // Upgrade Jul 2025
        ],
        supports7702: true,
        relayAdapt7702Contract: exports.RelayAdapt7702Contract[NetworkName.Arbitrum],
        relayAdapt7702SupportsExecuteNonce: exports.RelayAdapt7702SupportsExecuteNonce[NetworkName.Arbitrum],
        relayAdapt7702History: [
            '0x5a11a1777B39ef57A835320Ae0bb03611f45e127',
            '0x6fA84Bc1587CC90978dC9535d4d38DC74fa4b522',
            '0x48cf4b897f64D81212c1423D78a05E828d0cE19d',
            exports.RelayAdapt7702Contract[NetworkName.Arbitrum],
        ],
        railgunRegistryContract: exports.RailgunRegistryContract[NetworkName.Arbitrum],
        deploymentBlock: exports.RailgunProxyDeploymentBlock[NetworkName.Arbitrum],
        defaultEVMGasType: response_types_1.EVMGasType.Type2,
        poi: {
            launchBlock: 223895116,
            launchTimestamp: 1718900981, // Unix timestamp in seconds — Jun-20-2024 04:29:41 PM +UTC
        },
        poseidonMerkleAccumulatorV3Contract: exports.RailgunPoseidonMerkleAccumulatorV3Contract[NetworkName.Arbitrum],
        poseidonMerkleVerifierV3Contract: exports.RailgunPoseidonMerkleVerifierV3Contract[NetworkName.Arbitrum],
        tokenVaultV3Contract: exports.RailgunTokenVaultV3Contract[NetworkName.Arbitrum],
        deploymentBlockPoseidonMerkleAccumulatorV3: exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock[NetworkName.Arbitrum],
        supportsV3: false,
    },
    [NetworkName.Base]: {
        chain: {
            type: response_types_1.ChainType.EVM,
            id: 8453,
        },
        name: NetworkName.Base,
        publicName: 'Base',
        shortPublicName: 'Base',
        coingeckoId: 'base',
        baseToken: {
            symbol: 'ETH',
            wrappedSymbol: 'WETH',
            wrappedAddress: exports.BaseTokenWrappedAddress[NetworkName.Base],
            decimals: 18,
        },
        proxyContract: exports.RailgunProxyContract[NetworkName.Base],
        // Base is 7702-only: no classic relay adapt is deployed there, so this stays empty
        // permanently. Reaching Base also needs wallet's loadProvider to accept a network
        // without one, as it currently requires relayAdaptContract.
        relayAdaptContract: exports.RelayAdaptContract[NetworkName.Base],
        relayAdaptHistory: [],
        supports7702: true,
        relayAdapt7702Contract: exports.RelayAdapt7702Contract[NetworkName.Base],
        relayAdapt7702SupportsExecuteNonce: exports.RelayAdapt7702SupportsExecuteNonce[NetworkName.Base],
        // No prior deployments on Base.
        relayAdapt7702History: [exports.RelayAdapt7702Contract[NetworkName.Base]],
        railgunRegistryContract: exports.RailgunRegistryContract[NetworkName.Base],
        deploymentBlock: exports.RailgunProxyDeploymentBlock[NetworkName.Base],
        defaultEVMGasType: response_types_1.EVMGasType.Type2,
        poi: {
            launchBlock: 50224711,
            launchTimestamp: 1787238769, // Unix timestamp in seconds - Aug-20-2026 03:12:49 PM +UTC
        },
        poseidonMerkleAccumulatorV3Contract: exports.RailgunPoseidonMerkleAccumulatorV3Contract[NetworkName.Base],
        poseidonMerkleVerifierV3Contract: exports.RailgunPoseidonMerkleVerifierV3Contract[NetworkName.Base],
        tokenVaultV3Contract: exports.RailgunTokenVaultV3Contract[NetworkName.Base],
        deploymentBlockPoseidonMerkleAccumulatorV3: exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock[NetworkName.Base],
        supportsV3: false,
    },
    // TEST NETS
    [NetworkName.EthereumRopsten_DEPRECATED]: {
        deprecated: true,
        chain: {
            type: response_types_1.ChainType.EVM,
            id: 3,
        },
        name: NetworkName.EthereumRopsten_DEPRECATED,
        publicName: 'Ropsten Testnet',
        shortPublicName: 'Ropsten',
        coingeckoId: 'ethereum',
        baseToken: {
            symbol: 'ETH',
            wrappedSymbol: 'WETH',
            wrappedAddress: exports.BaseTokenWrappedAddress[NetworkName.EthereumRopsten_DEPRECATED],
            decimals: 18,
        },
        proxyContract: exports.RailgunProxyContract[NetworkName.EthereumRopsten_DEPRECATED],
        relayAdaptContract: exports.RelayAdaptContract[NetworkName.EthereumRopsten_DEPRECATED],
        relayAdaptHistory: [''],
        supports7702: false,
        relayAdapt7702Contract: exports.RelayAdapt7702Contract[NetworkName.EthereumRopsten_DEPRECATED],
        relayAdapt7702SupportsExecuteNonce: exports.RelayAdapt7702SupportsExecuteNonce[NetworkName.EthereumRopsten_DEPRECATED],
        relayAdapt7702History: [],
        railgunRegistryContract: exports.RailgunRegistryContract[NetworkName.EthereumRopsten_DEPRECATED],
        deploymentBlock: exports.RailgunProxyDeploymentBlock[NetworkName.EthereumRopsten_DEPRECATED],
        isTestnet: true,
        defaultEVMGasType: response_types_1.EVMGasType.Type2,
        poseidonMerkleAccumulatorV3Contract: exports.RailgunPoseidonMerkleAccumulatorV3Contract[NetworkName.EthereumRopsten_DEPRECATED],
        poseidonMerkleVerifierV3Contract: exports.RailgunPoseidonMerkleVerifierV3Contract[NetworkName.EthereumRopsten_DEPRECATED],
        tokenVaultV3Contract: exports.RailgunTokenVaultV3Contract[NetworkName.EthereumRopsten_DEPRECATED],
        deploymentBlockPoseidonMerkleAccumulatorV3: exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock[NetworkName.EthereumRopsten_DEPRECATED],
        supportsV3: false,
    },
    [NetworkName.EthereumGoerli_DEPRECATED]: {
        deprecated: true,
        chain: {
            type: response_types_1.ChainType.EVM,
            id: 5,
        },
        name: NetworkName.EthereumGoerli_DEPRECATED,
        publicName: 'Görli Testnet',
        shortPublicName: 'Görli',
        coingeckoId: 'ethereum',
        baseToken: {
            symbol: 'ETH',
            wrappedSymbol: 'WETH',
            wrappedAddress: exports.BaseTokenWrappedAddress[NetworkName.EthereumGoerli_DEPRECATED],
            decimals: 18,
        },
        proxyContract: exports.RailgunProxyContract[NetworkName.EthereumGoerli_DEPRECATED],
        relayAdaptContract: exports.RelayAdaptContract[NetworkName.EthereumGoerli_DEPRECATED],
        relayAdaptHistory: [
            '0xD147B7Dfa636a1c50A52bF6A6FE910680274eE24',
            '0x57F5925FeB79B1fd7Cc491F858D7fBc65502D3FE',
            '0x6E9C59F042acB1577A297eDE607c21Ff284846F3',
            '0x14a57CA7C5c1AD54fB6c642f428d973fcD696ED4', // V3.1 Update - Jan 2023
        ],
        supports7702: false,
        relayAdapt7702Contract: exports.RelayAdapt7702Contract[NetworkName.EthereumGoerli_DEPRECATED],
        relayAdapt7702SupportsExecuteNonce: exports.RelayAdapt7702SupportsExecuteNonce[NetworkName.EthereumGoerli_DEPRECATED],
        relayAdapt7702History: [],
        railgunRegistryContract: exports.RailgunRegistryContract[NetworkName.EthereumGoerli_DEPRECATED],
        deploymentBlock: exports.RailgunProxyDeploymentBlock[NetworkName.EthereumGoerli_DEPRECATED],
        isTestnet: true,
        defaultEVMGasType: response_types_1.EVMGasType.Type2,
        poi: {
            launchBlock: 9802000,
            launchTimestamp: 1380794400, // Unix timestamp in seconds — Oct 3, 2023, 12:00pm ET
        },
        poseidonMerkleAccumulatorV3Contract: exports.RailgunPoseidonMerkleAccumulatorV3Contract[NetworkName.EthereumGoerli_DEPRECATED],
        poseidonMerkleVerifierV3Contract: exports.RailgunPoseidonMerkleVerifierV3Contract[NetworkName.EthereumGoerli_DEPRECATED],
        tokenVaultV3Contract: exports.RailgunTokenVaultV3Contract[NetworkName.EthereumGoerli_DEPRECATED],
        deploymentBlockPoseidonMerkleAccumulatorV3: exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock[NetworkName.EthereumGoerli_DEPRECATED],
        supportsV3: false,
    },
    [NetworkName.EthereumSepolia]: {
        chain: {
            type: response_types_1.ChainType.EVM,
            id: 11155111,
        },
        name: NetworkName.EthereumSepolia,
        publicName: 'Sepolia Testnet',
        shortPublicName: 'Sepolia',
        coingeckoId: 'ethereum',
        baseToken: {
            symbol: 'ETH',
            wrappedSymbol: 'WETH',
            wrappedAddress: exports.BaseTokenWrappedAddress[NetworkName.EthereumSepolia],
            decimals: 18,
        },
        proxyContract: exports.RailgunProxyContract[NetworkName.EthereumSepolia],
        relayAdaptContract: exports.RelayAdaptContract[NetworkName.EthereumSepolia],
        relayAdaptHistory: [
            '0x7e3d929EbD5bDC84d02Bd3205c777578f33A214D', // Deployment - Apr 2024
        ],
        supports7702: true,
        relayAdapt7702Contract: exports.RelayAdapt7702Contract[NetworkName.EthereumSepolia],
        relayAdapt7702SupportsExecuteNonce: exports.RelayAdapt7702SupportsExecuteNonce[NetworkName.EthereumSepolia],
        relayAdapt7702History: [
            '0x19702345c059ac86a1f17434ebE0227D62F5965f',
            '0x2df3D82C06339387A4532C685daaF39A218Cf56E',
            exports.RelayAdapt7702Contract[NetworkName.EthereumSepolia],
        ],
        railgunRegistryContract: exports.RailgunRegistryContract[NetworkName.EthereumSepolia],
        deploymentBlock: exports.RailgunProxyDeploymentBlock[NetworkName.EthereumSepolia],
        isDevOnlyNetwork: true,
        isTestnet: true,
        defaultEVMGasType: response_types_1.EVMGasType.Type2,
        poi: {
            launchBlock: 5944700,
            launchTimestamp: 1716309480, // Unix timestamp in seconds — May-21-2024 12:38:00 AM +UTC
        },
        poseidonMerkleAccumulatorV3Contract: exports.RailgunPoseidonMerkleAccumulatorV3Contract[NetworkName.EthereumSepolia],
        poseidonMerkleVerifierV3Contract: exports.RailgunPoseidonMerkleVerifierV3Contract[NetworkName.EthereumSepolia],
        tokenVaultV3Contract: exports.RailgunTokenVaultV3Contract[NetworkName.EthereumSepolia],
        deploymentBlockPoseidonMerkleAccumulatorV3: exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock[NetworkName.EthereumSepolia],
        supportsV3: false,
    },
    [NetworkName.PolygonAmoy]: {
        deprecated: false,
        chain: {
            type: response_types_1.ChainType.EVM,
            id: 80002,
        },
        name: NetworkName.PolygonAmoy,
        publicName: 'Amoy Testnet',
        shortPublicName: 'Amoy',
        coingeckoId: 'polygon-pos',
        baseToken: {
            symbol: 'MATIC',
            wrappedSymbol: 'WMATIC',
            wrappedAddress: exports.BaseTokenWrappedAddress[NetworkName.PolygonAmoy],
            decimals: 18,
        },
        proxyContract: exports.RailgunProxyContract[NetworkName.PolygonAmoy],
        relayAdaptContract: exports.RelayAdaptContract[NetworkName.PolygonAmoy],
        relayAdaptHistory: [
            '0xc340f7E17A42154674d6B50190386C9a2982D12E', // Initial deployment
        ],
        supports7702: false,
        relayAdapt7702Contract: exports.RelayAdapt7702Contract[NetworkName.PolygonAmoy],
        relayAdapt7702SupportsExecuteNonce: exports.RelayAdapt7702SupportsExecuteNonce[NetworkName.PolygonAmoy],
        relayAdapt7702History: [],
        railgunRegistryContract: exports.RailgunRegistryContract[NetworkName.PolygonAmoy],
        deploymentBlock: exports.RailgunProxyDeploymentBlock[NetworkName.PolygonAmoy],
        isDevOnlyNetwork: true,
        isTestnet: true,
        defaultEVMGasType: response_types_1.EVMGasType.Type2,
        poseidonMerkleAccumulatorV3Contract: exports.RailgunPoseidonMerkleAccumulatorV3Contract[NetworkName.PolygonAmoy],
        poseidonMerkleVerifierV3Contract: exports.RailgunPoseidonMerkleVerifierV3Contract[NetworkName.PolygonAmoy],
        tokenVaultV3Contract: exports.RailgunTokenVaultV3Contract[NetworkName.PolygonAmoy],
        deploymentBlockPoseidonMerkleAccumulatorV3: exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock[NetworkName.PolygonAmoy],
        supportsV3: true,
    },
    [NetworkName.PolygonMumbai_DEPRECATED]: {
        deprecated: true,
        chain: {
            type: response_types_1.ChainType.EVM,
            id: 80001,
        },
        name: NetworkName.PolygonMumbai_DEPRECATED,
        publicName: 'Mumbai Testnet',
        shortPublicName: 'Mumbai',
        coingeckoId: 'polygon-pos',
        baseToken: {
            symbol: 'MATIC',
            wrappedSymbol: 'WMATIC',
            wrappedAddress: exports.BaseTokenWrappedAddress[NetworkName.PolygonMumbai_DEPRECATED],
            decimals: 18,
        },
        proxyContract: exports.RailgunProxyContract[NetworkName.PolygonMumbai_DEPRECATED],
        relayAdaptContract: exports.RelayAdaptContract[NetworkName.PolygonMumbai_DEPRECATED],
        relayAdaptHistory: [
            '0x8B936B018CeA1c1cc14961CAdabD36E7fe9192cD',
            '0x80efF1a8939C9B6E8C61Ed5Be683Eda21088B7E6',
            '0x17D36875D723Cf0dA250d404Ef4cA0aABE105837', // V3.1 Update - Jan 2023
        ],
        supports7702: false,
        relayAdapt7702Contract: exports.RelayAdapt7702Contract[NetworkName.PolygonMumbai_DEPRECATED],
        relayAdapt7702SupportsExecuteNonce: exports.RelayAdapt7702SupportsExecuteNonce[NetworkName.PolygonMumbai_DEPRECATED],
        relayAdapt7702History: [],
        railgunRegistryContract: exports.RailgunRegistryContract[NetworkName.PolygonMumbai_DEPRECATED],
        deploymentBlock: exports.RailgunProxyDeploymentBlock[NetworkName.PolygonMumbai_DEPRECATED],
        isDevOnlyNetwork: true,
        isTestnet: true,
        defaultEVMGasType: response_types_1.EVMGasType.Type2,
        poseidonMerkleAccumulatorV3Contract: exports.RailgunPoseidonMerkleAccumulatorV3Contract[NetworkName.PolygonMumbai_DEPRECATED],
        poseidonMerkleVerifierV3Contract: exports.RailgunPoseidonMerkleVerifierV3Contract[NetworkName.PolygonMumbai_DEPRECATED],
        tokenVaultV3Contract: exports.RailgunTokenVaultV3Contract[NetworkName.PolygonMumbai_DEPRECATED],
        deploymentBlockPoseidonMerkleAccumulatorV3: exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock[NetworkName.PolygonMumbai_DEPRECATED],
        supportsV3: true,
    },
    [NetworkName.ArbitrumGoerli_DEPRECATED]: {
        deprecated: true,
        chain: {
            type: response_types_1.ChainType.EVM,
            id: 421613,
        },
        name: NetworkName.ArbitrumGoerli_DEPRECATED,
        publicName: 'Arbitrum Görli Testnet',
        shortPublicName: 'Arbitrum Görli',
        coingeckoId: 'arbitrum-one',
        baseToken: {
            symbol: 'ETH',
            wrappedSymbol: 'WETH',
            wrappedAddress: exports.BaseTokenWrappedAddress[NetworkName.ArbitrumGoerli_DEPRECATED],
            decimals: 18,
        },
        proxyContract: exports.RailgunProxyContract[NetworkName.ArbitrumGoerli_DEPRECATED],
        relayAdaptContract: exports.RelayAdaptContract[NetworkName.ArbitrumGoerli_DEPRECATED],
        relayAdaptHistory: [
            '0x7E77d890179Aa683ac2B9A608bd8121255CAa917',
            '0x3eAf99B5EDc79D833AA8B6d18F0a8dd041e13eF6', // V3.1 Update - Jan 2023
        ],
        supports7702: false,
        relayAdapt7702Contract: exports.RelayAdapt7702Contract[NetworkName.ArbitrumGoerli_DEPRECATED],
        relayAdapt7702SupportsExecuteNonce: exports.RelayAdapt7702SupportsExecuteNonce[NetworkName.ArbitrumGoerli_DEPRECATED],
        relayAdapt7702History: [],
        railgunRegistryContract: exports.RailgunRegistryContract[NetworkName.ArbitrumGoerli_DEPRECATED],
        deploymentBlock: exports.RailgunProxyDeploymentBlock[NetworkName.ArbitrumGoerli_DEPRECATED],
        isTestnet: true,
        defaultEVMGasType: response_types_1.EVMGasType.Type2,
        poseidonMerkleAccumulatorV3Contract: exports.RailgunPoseidonMerkleAccumulatorV3Contract[NetworkName.ArbitrumGoerli_DEPRECATED],
        poseidonMerkleVerifierV3Contract: exports.RailgunPoseidonMerkleVerifierV3Contract[NetworkName.ArbitrumGoerli_DEPRECATED],
        tokenVaultV3Contract: exports.RailgunTokenVaultV3Contract[NetworkName.ArbitrumGoerli_DEPRECATED],
        deploymentBlockPoseidonMerkleAccumulatorV3: exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock[NetworkName.ArbitrumGoerli_DEPRECATED],
        supportsV3: false,
    },
    [NetworkName.Hardhat]: {
        chain: {
            type: response_types_1.ChainType.EVM,
            id: 31337,
        },
        name: NetworkName.Hardhat,
        publicName: 'Hardhat Testnet',
        shortPublicName: 'Hardhat',
        coingeckoId: '',
        baseToken: {
            symbol: 'ETH',
            wrappedSymbol: 'WETH',
            wrappedAddress: exports.BaseTokenWrappedAddress[NetworkName.Hardhat],
            decimals: 18,
        },
        proxyContract: exports.RailgunProxyContract[NetworkName.Hardhat],
        supports7702: true,
        relayAdaptContract: exports.RelayAdaptContract[NetworkName.Hardhat],
        relayAdaptHistory: [''],
        relayAdapt7702Contract: exports.RelayAdapt7702Contract[NetworkName.Hardhat],
        relayAdapt7702SupportsExecuteNonce: exports.RelayAdapt7702SupportsExecuteNonce[NetworkName.Hardhat],
        relayAdapt7702History: [exports.RelayAdapt7702Contract[NetworkName.Hardhat]],
        railgunRegistryContract: exports.RailgunRegistryContract[NetworkName.Hardhat],
        deploymentBlock: exports.RailgunProxyDeploymentBlock[NetworkName.Hardhat],
        isDevOnlyNetwork: true,
        isTestnet: true,
        defaultEVMGasType: response_types_1.EVMGasType.Type2,
        poseidonMerkleAccumulatorV3Contract: exports.RailgunPoseidonMerkleAccumulatorV3Contract[NetworkName.Hardhat],
        poseidonMerkleVerifierV3Contract: exports.RailgunPoseidonMerkleVerifierV3Contract[NetworkName.Hardhat],
        tokenVaultV3Contract: exports.RailgunTokenVaultV3Contract[NetworkName.Hardhat],
        deploymentBlockPoseidonMerkleAccumulatorV3: exports.RailgunPoseidonMerkleAccumulatorV3DeploymentBlock[NetworkName.Hardhat],
        supportsV3: true,
    },
};
//# sourceMappingURL=network-config.js.map