"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EphemeralKeyManager = void 0;
class EphemeralKeyManager {
    railgunWallet;
    encryptionKey;
    mnemonicPassword;
    constructor(railgunWallet, encryptionKey, mnemonicPassword) {
        this.railgunWallet = railgunWallet;
        this.encryptionKey = encryptionKey;
        this.mnemonicPassword = mnemonicPassword;
    }
    async getWallet(chainId, index) {
        return this.railgunWallet.getEphemeralWallet(this.encryptionKey, chainId, index, this.mnemonicPassword);
    }
    async getCurrentWallet(chainId) {
        const index = await this.railgunWallet.getEphemeralKeyIndex(chainId);
        return this.getWallet(chainId, index);
    }
    async getNextWallet(chainId) {
        const nextIndex = await this.railgunWallet.incrementEphemeralKeyIndex(chainId);
        return this.getWallet(chainId, nextIndex);
    }
    async scanHistoryForEphemeralIndex(chain, scanLimit = 100) {
        if (!this.railgunWallet.isCanonicalEphemeralProvider()) {
            throw new Error('scanHistoryForEphemeralIndex is only supported for the default ephemeral provider. ' +
                'A custom ephemeral signer provider must manage its own index.');
        }
        const chainId = BigInt(chain.id);
        const history = await this.railgunWallet.getTransactionHistory(chain, undefined);
        const unshieldRecipients = new Set();
        for (const entry of history) {
            for (const unshield of entry.unshieldTokenAmounts) {
                unshieldRecipients.add(unshield.recipientAddress.toLowerCase());
            }
        }
        if (unshieldRecipients.size === 0) {
            return 0;
        }
        let maxUsedIndex = -1;
        let currentIndex = 0;
        let gapCount = 0;
        const gapLimit = 20;
        while (currentIndex < scanLimit && gapCount < gapLimit) {
            // eslint-disable-next-line no-await-in-loop
            const wallet = await this.getWallet(chainId, currentIndex);
            const address = wallet.address.toLowerCase();
            if (unshieldRecipients.has(address)) {
                maxUsedIndex = currentIndex;
                gapCount = 0;
            }
            else {
                gapCount += 1;
            }
            currentIndex += 1;
        }
        // Raise the stored index atomically so a concurrent ratchet cannot be clobbered.
        const nextIndex = maxUsedIndex + 1;
        return this.railgunWallet.setEphemeralKeyIndexIfGreater(chainId, nextIndex);
    }
}
exports.EphemeralKeyManager = EphemeralKeyManager;
//# sourceMappingURL=ephemeral-key-manager.js.map