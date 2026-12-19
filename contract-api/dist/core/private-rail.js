import { quoteCoinsPrivately, runCoinsPrivately, shieldErc20, isPrivacySupported, } from "../private-coin.js";
/** The RAILGUN binding over the existing private-coin machinery. */
export class RailgunRail {
    host;
    name = "RAILGUN";
    constructor(host) {
        this.host = host;
    }
    supported(chainId) {
        return isPrivacySupported(chainId);
    }
    async shield(token, amount) {
        const h = this.host;
        if (!h.railgunAddress || !h.shieldPrivateKey)
            throw new Error("shield needs railgunAddress + shieldPrivateKey on the host");
        return shieldErc20({ ...h, railgunAddress: h.railgunAddress, shieldPrivateKey: h.shieldPrivateKey }, token, amount);
    }
    async execute(calls, onStatus) {
        return runCoinsPrivately(this.host, calls, onStatus);
    }
    async quote(calls) {
        return quoteCoinsPrivately(this.host, calls);
    }
}
/** Registry: the rail for a chain, when any exists. */
export function railForChain(host) {
    const r = new RailgunRail(host);
    return r.supported(host.chainId) ? r : null;
}
