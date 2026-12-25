"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EphemeralAccount = void 0;
class EphemeralAccount {
    wallet;
    constructor(wallet) {
        this.wallet = wallet;
    }
    get address() {
        return this.wallet.address;
    }
    get signer() {
        return this.wallet;
    }
}
exports.EphemeralAccount = EphemeralAccount;
//# sourceMappingURL=ephemeral-account.js.map