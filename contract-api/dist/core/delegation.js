import { AbiCoder, Interface, getAddress, isHexString, solidityPacked } from "ethers";
export const NATIVE_TRANSFER_PERMISSION = "gkgo-native-transfer-v1";
export const MAX_NATIVE_GRANT_LIFETIME = 30 * 24 * 60 * 60;
export const SINGLE_CALL_MODE = `0x${"00".repeat(32)}`;
export const ATOMIC_BATCH_MODE = `0x01${"00".repeat(31)}`;
const managerAbi = new Interface(["function redeemDelegations(bytes[],bytes32[],bytes[])"]);
const coder = AbiCoder.defaultAbiCoder();
/** Encode ERC-7710 redemption without selecting a signer or submission path. */
export function encodeRedemption(items) {
    if (!items.length)
        throw new Error("empty redemption");
    const contexts = [], modes = [], executions = [];
    for (const { context, calls } of items) {
        if (!isHexString(context, true) || context === "0x" || !calls.length)
            throw new Error("invalid redemption");
        contexts.push(context);
        const tuples = calls.map(({ target, value, data }) => [target, value, data]);
        const [first] = tuples;
        if (!first)
            throw new Error("invalid redemption");
        if (tuples.length === 1) {
            modes.push(SINGLE_CALL_MODE);
            executions.push(solidityPacked(["address", "uint256", "bytes"], first));
        }
        else {
            modes.push(ATOMIC_BATCH_MODE);
            executions.push(coder.encode(["tuple(address,uint256,bytes)[]"], [tuples]));
        }
    }
    return managerAbi.encodeFunctionData("redeemDelegations", [contexts, modes, executions]);
}
function rpcError(code, message) {
    throw Object.assign(new Error(message), { code });
}
function address(value) {
    try {
        const checked = getAddress(String(value));
        if (BigInt(checked) !== 0n)
            return checked;
    }
    catch { /* reject below */ }
    return rpcError(-32602, "invalid address");
}
function object(value) {
    if (value && typeof value === "object" && !Array.isArray(value))
        return value;
    return rpcError(-32602, "expected object");
}
function quantity(value) {
    if (typeof value !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(value))
        return rpcError(-32602, "invalid quantity");
    return `0x${BigInt(value).toString(16)}`;
}
function keys(input, allowed) {
    if (Object.keys(input).some((key) => !allowed.includes(key)))
        rpcError(-32602, "unknown permission field");
}
function readGrant(params, backend) {
    if (params.length !== 1)
        rpcError(-32602, "v1 requires exactly one permission request");
    const req = object(params[0]);
    keys(req, ["chainId", "from", "to", "permission", "rules"]);
    const chainId = quantity(req.chainId);
    const from = address(req.from ?? backend.account), to = address(req.to);
    if (chainId !== quantity(backend.chainId) || from !== address(backend.account))
        rpcError(4100, "wrong account or chain");
    const permission = object(req.permission);
    keys(permission, ["type", "data", "isAdjustmentAllowed"]);
    if (permission.type !== NATIVE_TRANSFER_PERMISSION || typeof permission.isAdjustmentAllowed !== "boolean") {
        rpcError(4200, "unsupported permission type");
    }
    const data = object(permission.data);
    keys(data, ["recipient", "allowance"]);
    const recipient = address(data.recipient), allowance = quantity(data.allowance);
    if (from === to || from === recipient || BigInt(allowance) === 0n)
        rpcError(-32602, "invalid native transfer grant");
    if (!Array.isArray(req.rules) || req.rules.length !== 1)
        rpcError(-32602, "expiry rule required");
    const expiry = object(req.rules[0]);
    keys(expiry, ["type", "data"]);
    const rule = object(expiry.data);
    keys(rule, ["timestamp"]);
    const timestamp = rule.timestamp;
    if (expiry.type !== "expiry" || typeof timestamp !== "number" || !Number.isSafeInteger(timestamp)) {
        rpcError(-32602, "invalid expiry rule");
    }
    return { chainId, from, to, permission: { type: NATIVE_TRANSFER_PERMISSION,
            isAdjustmentAllowed: permission.isAdjustmentAllowed, data: { recipient, allowance } },
        rules: [{ type: "expiry", data: { timestamp } }] };
}
function appliedGrant(request, decision, now) {
    const allowance = quantity(decision.allowance ?? request.permission.data.allowance);
    const timestamp = decision.expiry ?? request.rules[0].data.timestamp;
    if (BigInt(allowance) === 0n || BigInt(allowance) > BigInt(request.permission.data.allowance) ||
        !Number.isSafeInteger(timestamp) || timestamp > request.rules[0].data.timestamp) {
        rpcError(-32602, "cannot widen a permission");
    }
    const changed = allowance !== request.permission.data.allowance || timestamp !== request.rules[0].data.timestamp;
    if (changed && !request.permission.isAdjustmentAllowed)
        rpcError(4001, "permission cannot be adjusted");
    if (timestamp <= now || timestamp - now > MAX_NATIVE_GRANT_LIFETIME)
        rpcError(-32602, "expiry outside grant lifetime");
    const effective = structuredClone(request);
    effective.permission.data.allowance = allowance;
    effective.rules[0].data.timestamp = timestamp;
    return { effective, changed };
}
/** A connected provider session. Derive the origin from the trusted transport, not RPC params. */
export function nativeGrantProvider(origin, backend, ui, store) {
    if (!/^https?:\/\//.test(origin) || new URL(origin).origin !== origin)
        throw new Error("trusted web origin required");
    async function records() {
        const grants = (await store.list(origin)).filter((g) => g.from === address(backend.account) && g.chainId === quantity(backend.chainId));
        const live = await Promise.all(grants.map((g) => backend.notRevoked(g)));
        return grants.filter((_, i) => live[i]);
    }
    return async ({ method, params = [] }) => {
        if (!Array.isArray(params))
            rpcError(-32602, "expected array params");
        switch (method) {
            case "wallet_getSupportedExecutionPermissions":
                if (params.length)
                    rpcError(-32602, "expected empty params");
                return await backend.available()
                    ? { [NATIVE_TRANSFER_PERMISSION]: { chainIds: [quantity(backend.chainId)], ruleTypes: ["expiry"] } } : {};
            case "wallet_getGrantedExecutionPermissions":
                if (params.length)
                    rpcError(-32602, "expected empty params");
                return records();
            case "wallet_requestExecutionPermissions": {
                if (!await backend.available())
                    rpcError(4200, "account does not support delegation");
                const request = readGrant(params, backend);
                if (request.rules[0].data.timestamp <= await backend.now())
                    rpcError(-32602, "permission already expired");
                const decision = await ui.approve(origin, structuredClone(request));
                if (!decision)
                    return rpcError(4001, "permission declined");
                const { effective, changed } = appliedGrant(request, decision, await backend.now());
                if (changed && !await ui.confirmAdjustment(origin, structuredClone(effective)))
                    rpcError(4001, "adjustment declined");
                const result = await backend.issue(structuredClone(effective));
                const grant = { ...effective, ...result, dependencies: [] };
                await store.put(origin, structuredClone(grant));
                return [grant];
            }
            case "wallet_revokeExecutionPermission": {
                if (params.length !== 1)
                    rpcError(-32602, "expected one revoke parameter");
                const req = object(params[0]);
                keys(req, ["permissionContext"]);
                if (typeof req.permissionContext !== "string" || !isHexString(req.permissionContext, true)) {
                    rpcError(-32602, "invalid permission context");
                }
                const grant = (await records()).find((g) => g.context.toLowerCase() === String(req.permissionContext).toLowerCase());
                if (!grant)
                    return rpcError(4100, "permission not granted to this origin");
                if (!await ui.confirmRevocation(origin, structuredClone(grant)))
                    rpcError(4001, "revocation declined");
                await backend.revoke(grant);
                await store.remove(origin, grant);
                return null;
            }
            default: return rpcError(4200, "unsupported method");
        }
    };
}
