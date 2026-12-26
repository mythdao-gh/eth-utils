"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MOCK_FALLBACK_PROVIDER_JSON_CONFIG_ETHEREUM = exports.MOCK_FALLBACK_PROVIDER_JSON_CONFIG_SEPOLIA = exports.MOCK_FALLBACK_PROVIDER_JSON_CONFIG_POLYGON = exports.MOCK_POI_PROOF_PROGRESS_CALLBACK_CALLBACK = exports.MOCK_BALANCES_UPDATE_CALLBACK = exports.MOCK_TRANSACTION_GAS_DETAILS_SERIALIZED_TYPE_2 = exports.MOCK_FEE_TOKEN_DETAILS = exports.MOCK_TOKEN_FEE = exports.MOCK_NFT_AMOUNT_RECIPIENTS_UNSHIELD = exports.MOCK_NFT_AMOUNT_RECIPIENTS = exports.MOCK_FORMATTED_BROADCASTER_FEE_COMMITMENT_CIPHERTEXT_V3 = exports.MOCK_FORMATTED_BROADCASTER_FEE_COMMITMENT_CIPHERTEXT_V2 = exports.MOCK_COMMITMENT_HASH = exports.MOCK_BOUND_PARAMS_V3 = exports.MOCK_BOUND_PARAMS_V2 = exports.MOCK_NULLIFIERS = exports.MOCK_COMMITMENTS = exports.MOCK_NFT_AMOUNTS = exports.MOCK_ERC20_RECIPIENTS = exports.MOCK_TOKEN_AMOUNTS = exports.MOCK_TOKEN_AMOUNTS_TOKEN_1_ONLY = exports.TEST_WALLET_SOURCE = exports.TEST_POLYGON_RPC = exports.MOCK_NFT_ADDRESS = exports.MOCK_TOKEN_ADDRESS_2 = exports.MOCK_TOKEN_ADDRESS = exports.MOCK_ETH_WALLET_ADDRESS = exports.MOCK_RAILGUN_WALLET_ADDRESS = exports.MOCK_MEMO = exports.MOCK_DB_ENCRYPTION_KEY = exports.MOCK_MNEMONIC_2 = exports.MOCK_MNEMONIC = void 0;
const shared_models_1 = require("@railgun-community/shared-models");
exports.MOCK_MNEMONIC = 'test test test test test test test test test test test junk';
exports.MOCK_MNEMONIC_2 = 'pause crystal tornado alcohol genre cement fade large song like bag where';
exports.MOCK_DB_ENCRYPTION_KEY = '0101010101010101010101010101010101010101010101010101010101010101';
exports.MOCK_MEMO = 'A nice little mock memo, and how bout a little more for ya? 🤩';
exports.MOCK_RAILGUN_WALLET_ADDRESS = '0zk1q8hxknrs97q8pjxaagwthzc0df99rzmhl2xnlxmgv9akv32sua0kfrv7j6fe3z53llhxknrs97q8pjxaagwthzc0df99rzmhl2xnlxmgv9akv32sua0kg0zpzts';
exports.MOCK_ETH_WALLET_ADDRESS = '0x9E9F988356f46744Ee0374A17a5Fa1a3A3cC3777';
exports.MOCK_TOKEN_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3';
exports.MOCK_TOKEN_ADDRESS_2 = '0xe76C6c83af64e4C60245D8C7dE953DF673a7A33D';
exports.MOCK_NFT_ADDRESS = '0xbc4ca0eda7647a8ab7c2061c2e118a18a936f13d';
exports.TEST_POLYGON_RPC = 'https://polygon-rpc.com';
exports.TEST_WALLET_SOURCE = 'test engine';
exports.MOCK_TOKEN_AMOUNTS_TOKEN_1_ONLY = [
    {
        tokenAddress: exports.MOCK_TOKEN_ADDRESS,
        amount: BigInt(0x100),
    },
];
exports.MOCK_TOKEN_AMOUNTS = [
    {
        tokenAddress: exports.MOCK_TOKEN_ADDRESS,
        amount: BigInt(0x100),
    },
    {
        tokenAddress: exports.MOCK_TOKEN_ADDRESS_2,
        amount: BigInt(0x200),
    },
];
exports.MOCK_ERC20_RECIPIENTS = [
    {
        tokenAddress: exports.MOCK_TOKEN_ADDRESS,
        recipientAddress: exports.MOCK_RAILGUN_WALLET_ADDRESS,
    },
    {
        tokenAddress: exports.MOCK_TOKEN_ADDRESS_2,
        recipientAddress: exports.MOCK_RAILGUN_WALLET_ADDRESS,
    },
];
exports.MOCK_NFT_AMOUNTS = [
    {
        nftAddress: exports.MOCK_NFT_ADDRESS,
        nftTokenType: shared_models_1.NFTTokenType.ERC721,
        tokenSubID: '0x01',
        amount: BigInt(0x01),
    },
    {
        nftAddress: exports.MOCK_NFT_ADDRESS,
        nftTokenType: shared_models_1.NFTTokenType.ERC1155,
        tokenSubID: '0x02',
        amount: BigInt(0x02),
    },
];
exports.MOCK_COMMITMENTS = [
    '0x0000000000000000000000000000000000000000000000000000000000000003',
];
exports.MOCK_NULLIFIERS = [
    '0x0000000000000000000000000000000000000000000000000000000000000001',
    '0x0000000000000000000000000000000000000000000000000000000000000002',
];
exports.MOCK_BOUND_PARAMS_V2 = {
    commitmentCiphertext: [
        {
            ciphertext: [
                '0x7d6854cd1fc49f0602ccd933422ed2e2ee070a9f1806843d5c81c08253134950',
                '0x8f54329134103720a7dac44d6f2a632ff18e7599b9bc1bf39d639e998a223b80',
                '0xed1ec36daf72e389fc567b2b5507fb6bff80b601bd3c0c441e4e97f28551f2f2',
                '0xede74ef3a06347178de5e4204f6bf8c475be62bcdb9911bd31be952f2e8af096',
            ],
            blindedSenderViewingKey: '0x898bc07d416014a2854f756b9f8873bde925b043e9e01ea6d97183b91217b5b6',
            blindedReceiverViewingKey: '0x898bc07d416014a2854f756b9f8873bde925b043e9e01ea6d97183b91217b5b6',
            memo: '0x',
            annotationData: '0xfaeb57df19481f9ad59b8619a5687b2623aa2280d0df93aa77258326df9e6657bbdb72d305e1373906a47c6e684c34c2553c7e061baac1f744e8ece042c6',
        },
    ],
};
exports.MOCK_BOUND_PARAMS_V3 = {
    local: {
        commitmentCiphertext: [
            {
                ciphertext: '0x7d6854cd1fc49f0602ccd933422ed2e2ee070a9f1806843d5c81c082531349508f54329134103720a7dac44d6f2a632ff18e7599b9bc1bf39d639e998a223b80ed1ec36daf72e389fc567b2b5507fb6bff80b601bd3c0c441e4e97f28551f2f2ede74ef3a06347178de5e4204f6bf8c475be62bcdb9911bd31be952f2e8af096',
                blindedSenderViewingKey: '0x898bc07d416014a2854f756b9f8873bde925b043e9e01ea6d97183b91217b5b6',
                blindedReceiverViewingKey: '0x898bc07d416014a2854f756b9f8873bde925b043e9e01ea6d97183b91217b5b6',
            },
        ],
    },
};
exports.MOCK_COMMITMENT_HASH = '0x2b13bccd4974c797df42a89221ed6e19e50c32055058cdcc5a8ea836233e4cab';
exports.MOCK_FORMATTED_BROADCASTER_FEE_COMMITMENT_CIPHERTEXT_V2 = {
    annotationData: '0xfaeb57df19481f9ad59b8619a5687b2623aa2280d0df93aa77258326df9e6657bbdb72d305e1373906a47c6e684c34c2553c7e061baac1f744e8ece042c6',
    blindedReceiverViewingKey: '898bc07d416014a2854f756b9f8873bde925b043e9e01ea6d97183b91217b5b6',
    blindedSenderViewingKey: '898bc07d416014a2854f756b9f8873bde925b043e9e01ea6d97183b91217b5b6',
    ciphertext: {
        data: [
            '8f54329134103720a7dac44d6f2a632ff18e7599b9bc1bf39d639e998a223b80',
            'ed1ec36daf72e389fc567b2b5507fb6bff80b601bd3c0c441e4e97f28551f2f2',
            'ede74ef3a06347178de5e4204f6bf8c475be62bcdb9911bd31be952f2e8af096',
        ],
        iv: '7d6854cd1fc49f0602ccd933422ed2e2',
        tag: 'ee070a9f1806843d5c81c08253134950',
    },
    memo: '0x',
};
exports.MOCK_FORMATTED_BROADCASTER_FEE_COMMITMENT_CIPHERTEXT_V3 = {
    blindedReceiverViewingKey: '898bc07d416014a2854f756b9f8873bde925b043e9e01ea6d97183b91217b5b6',
    blindedSenderViewingKey: '898bc07d416014a2854f756b9f8873bde925b043e9e01ea6d97183b91217b5b6',
    ciphertext: {
        algorithm: shared_models_1.XChaChaEncryptionAlgorithm.XChaChaPoly1305,
        nonce: '7d6854cd1fc49f0602ccd933422ed2e2',
        bundle: 'ee070a9f1806843d5c81c082531349508f54329134103720a7dac44d6f2a632ff18e7599b9bc1bf39d639e998a223b80ed1ec36daf72e389fc567b2b5507fb6bff80b601bd3c0c441e4e97f28551f2f2ede74ef3a06347178de5e4204f6bf8c475be62bcdb9911bd31be952f2e8af096',
    },
};
exports.MOCK_NFT_AMOUNT_RECIPIENTS = exports.MOCK_NFT_AMOUNTS.map(nftAmount => ({
    ...nftAmount,
    recipientAddress: exports.MOCK_RAILGUN_WALLET_ADDRESS,
}));
exports.MOCK_NFT_AMOUNT_RECIPIENTS_UNSHIELD = exports.MOCK_NFT_AMOUNT_RECIPIENTS.map(nftAmountRecipient => ({
    ...nftAmountRecipient,
    recipientAddress: exports.MOCK_ETH_WALLET_ADDRESS,
}));
exports.MOCK_TOKEN_FEE = {
    tokenAddress: exports.MOCK_TOKEN_ADDRESS,
    amount: BigInt(0x0300),
};
exports.MOCK_FEE_TOKEN_DETAILS = {
    tokenAddress: exports.MOCK_TOKEN_ADDRESS,
    feePerUnitGas: BigInt('0x2000000000000000000'), // 2x
};
exports.MOCK_TRANSACTION_GAS_DETAILS_SERIALIZED_TYPE_2 = {
    evmGasType: shared_models_1.EVMGasType.Type2,
    gasEstimate: 0n,
    maxFeePerGas: BigInt('0x1234567890'),
    maxPriorityFeePerGas: BigInt('0x123456'),
};
const MOCK_BALANCES_UPDATE_CALLBACK = () => {
    // noop
};
exports.MOCK_BALANCES_UPDATE_CALLBACK = MOCK_BALANCES_UPDATE_CALLBACK;
const MOCK_POI_PROOF_PROGRESS_CALLBACK_CALLBACK = () => {
    // noop
};
exports.MOCK_POI_PROOF_PROGRESS_CALLBACK_CALLBACK = MOCK_POI_PROOF_PROGRESS_CALLBACK_CALLBACK;
exports.MOCK_FALLBACK_PROVIDER_JSON_CONFIG_POLYGON = {
    chainId: 137,
    providers: [
        {
            provider: 'https://rpc-mainnet.matic.quiknode.pro',
            priority: 3,
            weight: 3,
            maxLogsPerBatch: 2,
            stallTimeout: 2500,
        },
        {
            provider: 'https://polygon-bor-rpc.publicnode.com',
            priority: 3,
            weight: 2,
            maxLogsPerBatch: 5,
            stallTimeout: 2500,
        },
        {
            provider: 'https://rpc.ankr.com/polygon',
            priority: 3,
            weight: 2,
            maxLogsPerBatch: 5,
        },
    ],
};
// When ALCHEMY_API_KEY is set, Alchemy leads the Sepolia config: listeners poll the
// first provider, and weight 5 meets the default quorum (ceil(10 / 2)) on its own.
const alchemyApiKey = process.env.ALCHEMY_API_KEY;
const ALCHEMY_SEPOLIA_PROVIDERS = typeof alchemyApiKey === 'string' && alchemyApiKey.length > 0
    ? [
        {
            provider: `https://eth-sepolia.g.alchemy.com/v2/${alchemyApiKey}`,
            priority: 1,
            weight: 5,
            maxLogsPerBatch: 5,
            stallTimeout: 2500,
        },
    ]
    : [];
exports.MOCK_FALLBACK_PROVIDER_JSON_CONFIG_SEPOLIA = {
    chainId: 11155111,
    providers: [
        ...ALCHEMY_SEPOLIA_PROVIDERS,
        {
            provider: 'https://ethereum-sepolia-rpc.publicnode.com',
            priority: 3,
            weight: 3,
            maxLogsPerBatch: 2,
            stallTimeout: 2500,
        },
        {
            provider: 'https://1rpc.io/sepolia',
            priority: 3,
            weight: 2,
            maxLogsPerBatch: 5,
        },
    ],
};
exports.MOCK_FALLBACK_PROVIDER_JSON_CONFIG_ETHEREUM = {
    chainId: 1,
    providers: [
        {
            provider: 'https://eth.llamarpc.com',
            priority: 3,
            weight: 3,
            maxLogsPerBatch: 2,
            stallTimeout: 2500,
        },
        {
            provider: 'https://rpc.ankr.com/eth',
            priority: 3,
            weight: 2,
            maxLogsPerBatch: 5,
        },
    ],
};
//# sourceMappingURL=mocks.test.js.map