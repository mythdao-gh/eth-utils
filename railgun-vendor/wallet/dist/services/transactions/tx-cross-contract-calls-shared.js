"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRelayAdaptShieldNFTRecipients = exports.createNFTTokenDataFromRailgunNFTAmount = void 0;
const engine_1 = require("@railgun-community/engine");
const utils_1 = require("../../utils");
const shared_formatters_1 = require("../railgun/quick-sync/shared-formatters");
const createNFTTokenDataFromRailgunNFTAmount = (nftAmount) => {
    const tokenSubIDHex = (0, utils_1.isDecimalStr)(nftAmount.tokenSubID)
        ? (0, shared_formatters_1.bigIntStringToHex)(nftAmount.tokenSubID)
        : nftAmount.tokenSubID;
    return {
        tokenAddress: engine_1.ByteUtils.formatToByteLength(nftAmount.nftAddress, engine_1.ByteLength.Address, true),
        tokenType: nftAmount.nftTokenType,
        tokenSubID: engine_1.ByteUtils.formatToByteLength(tokenSubIDHex, engine_1.ByteLength.UINT_256, true),
    };
};
exports.createNFTTokenDataFromRailgunNFTAmount = createNFTTokenDataFromRailgunNFTAmount;
const createRelayAdaptShieldNFTRecipients = (relayAdaptShieldNFTRecipients) => {
    return relayAdaptShieldNFTRecipients.map((nftRecipient) => ({
        nftTokenData: (0, exports.createNFTTokenDataFromRailgunNFTAmount)(nftRecipient),
        recipientAddress: nftRecipient.recipientAddress,
    }));
};
exports.createRelayAdaptShieldNFTRecipients = createRelayAdaptShieldNFTRecipients;
//# sourceMappingURL=tx-cross-contract-calls-shared.js.map