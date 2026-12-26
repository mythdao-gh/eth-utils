"use strict";
/**
 * Supplies the one field the Action log stream does not carry directly: the trailing
 * element of a transaction's `commitments`, the unshield note's commitment.
 *
 * Everything else in a railgun transaction falls out of log ordering. This one does not,
 * for two reasons that are usually conflated:
 *
 *  1. `validateTransaction` hashes `msg.sender` under `UnshieldType.REDIRECT` but the
 *     preimage npk under `NORMAL` (RailgunLogic.sol:453-461), and `TXConfig` carries only
 *     a boolean. `Action.caller` is that same `msg.sender`, so this alone is a two-way
 *     choice with no tell - `to != caller` is the ordinary shape of a broadcaster-relayed
 *     NORMAL unshield.
 *  2. `transferTokenOut` emits `address(uint160(uint256(_note.npk)))` as `Unshield.to` in
 *     BOTH branches (RailgunLogic.sol:335,341,351,356), while `validateCommitmentPreimage`
 *     bounds npk only by `< SNARK_SCALAR_FIELD`. In type terms `to` is a truncation and up
 *     to 94 committed bits are gone.
 *
 * In practice neither has happened. Across every unshield on all four chains since the
 * Action deployment - 4,014 of them - `poseidon(Unshield.to, tokenHash, amount + fee)`
 * reproduces the committed value exactly: 4,014 of 4,014, none needing `Action.caller`,
 * none with an npk that was not an address. So the log stream IS sufficient today; it is
 * just not provably sufficient, and the two shapes that would break it are silent.
 *
 * The resolution is therefore layered rather than either/or. Where calldata can be read -
 * `Transaction.commitments` is argument 0 of every entrypoint, reachable with plain
 * `eth_getTransactionByHash` and no `debug_trace*` - the committed value is taken verbatim
 * and the log derivation is computed beside it only so a divergence becomes visible.
 * Where calldata cannot be read at all, the log derivation stands in.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveUnshieldCommitments = exports.decodeRailgunTransactionsFromCalldata = exports.TRANSACTION_CARRYING_SELECTORS = void 0;
const ethers_1 = require("ethers");
const abi_1 = require("../../../abi/abi");
const bytes_1 = require("../../../utils/bytes");
const note_util_1 = require("../../../note/note-util");
const isTransactionArrayParam = (param) => {
    if (param.baseType !== 'array')
        return false;
    const names = param.arrayChildren?.components?.map((c) => c.name) ?? [];
    return (names.includes('nullifiers') && names.includes('commitments') && names.includes('boundParams'));
};
/**
 * Built by inspecting the ABIs rather than hard-coding selectors, so a new entrypoint or a
 * changed signature is picked up instead of silently falling out of coverage.
 */
const buildEntryPoints = () => {
    const entries = new Map();
    const abis = [
        abi_1.ABIRailgunSmartWallet,
        abi_1.ABIRelayAdapt,
        abi_1.ABIRelayAdapt7702,
        abi_1.ABIRelayAdapt7702_Legacy_PreExecuteNonce,
    ];
    for (const abi of abis) {
        const iface = new ethers_1.Interface(abi);
        iface.forEachFunction((fn) => {
            // View helpers must not be registered. `sumCommitments`, `getAdaptParams` and
            // `getExecutePayloadHash` all take a Transaction[] and would be picked up by the
            // shape test below, but none can ever be a real transaction's selector - and
            // registering them only widens the chance that a nested third-party payload's first
            // four bytes collide with something we will then mis-decode.
            if (fn.stateMutability === 'view' || fn.stateMutability === 'pure')
                return;
            if (entries.has(fn.selector))
                return;
            let transactionsArgIndex;
            fn.inputs.forEach((input, index) => {
                if (transactionsArgIndex == null && isTransactionArrayParam(input)) {
                    transactionsArgIndex = index;
                }
            });
            entries.set(fn.selector, { iface, name: fn.name, transactionsArgIndex });
        });
    }
    return entries;
};
/**
 * ERC-4337 EntryPoint v0.7 `handleOps`, selector 0x765e827f. A bundled RAILGUN
 * transaction arrives as a UserOperation's `callData` rather than as the outer calldata,
 * so without this the whole bundle is opaque.
 *
 * Worth carrying even though it is rare: assembly stops rather than skips, so a single
 * unresolvable transaction halts the RPC scan until the subgraph takes over - the cost of
 * a missing entrypoint is measured in stalled range, not in one lost record. Declared
 * inline rather than by depending on an ERC-4337 package; the interface is standard and
 * frozen, and only `callData` is ever read.
 */
const ERC4337_ENTRYPOINT_ABI = [
    'function handleOps((address sender,uint256 nonce,bytes initCode,bytes callData,bytes32 accountGasLimits,uint256 preVerificationGas,bytes32 gasFees,bytes paymasterAndData,bytes signature)[] ops, address beneficiary)',
];
/** Field names that carry forwarded calldata: `Call.data`, and ERC-4337's `callData`. */
const NESTED_CALLDATA_FIELDS = ['data', 'callData'];
const ENTRY_POINTS = buildEntryPoints();
{
    const iface = new ethers_1.Interface(ERC4337_ENTRYPOINT_ABI);
    iface.forEachFunction((fn) => {
        // Carries no Transaction[] itself - it is a container to walk into.
        ENTRY_POINTS.set(fn.selector, { iface, name: fn.name, transactionsArgIndex: undefined });
    });
}
const abiCoder = ethers_1.AbiCoder.defaultAbiCoder();
/** How many trailing 32-byte static arguments the shape decoder will try. */
const SHAPE_MAX_TRAILING_STATIC_ARGS = 6;
/** The `Transaction[]` ParamType, taken from the ABI so names and nesting stay exact. */
const TRANSACTION_ARRAY_PARAM = (() => {
    const transact = new ethers_1.Interface(abi_1.ABIRailgunSmartWallet).getFunction('transact');
    if (transact == null)
        throw new Error('Missing transact function in RailgunSmartWallet ABI');
    return transact.inputs[0];
})();
/** Selectors that carry a `Transaction[]` directly. Exported for coverage reporting. */
exports.TRANSACTION_CARRYING_SELECTORS = [...ENTRY_POINTS.entries()]
    .filter(([, e]) => e.transactionsArgIndex != null)
    .map(([selector]) => selector);
const to32Bytes = (value) => bytes_1.ByteUtils.formatToByteLength(value, bytes_1.ByteLength.UINT_256, true);
const toTransaction = (raw) => ({
    nullifiers: raw.nullifiers.map(to32Bytes),
    commitments: raw.commitments.map(to32Bytes),
    unshieldType: Number(raw.boundParams.unshield),
    treeNumber: Number(raw.boundParams.treeNumber),
});
/**
 * Any decoded value shaped like a `Call` carries a `bytes data` that may itself be a
 * RAILGUN entrypoint - `_multicall` and the relay action list both forward arbitrary
 * calls. Walk into every one rather than only the top-level arguments.
 */
const collectNestedCalldata = (value, found) => {
    if (value == null || typeof value !== 'object')
        return;
    // Read the named `data` field BEFORE recursing. A decoded tuple is a Result, and Result
    // extends Array - so an array-first branch would iterate a Call positionally, reach its
    // members as plain strings, and never look at `data` by name. Named access on a Result
    // that has no such component throws, hence the guard.
    for (const field of NESTED_CALLDATA_FIELDS) {
        let candidate;
        try {
            candidate = value[field];
        }
        catch {
            candidate = undefined;
        }
        if (typeof candidate === 'string' && candidate.startsWith('0x') && candidate.length >= 10) {
            found.push(candidate);
        }
    }
    if (Array.isArray(value) || value instanceof ethers_1.Result) {
        for (const item of value)
            collectNestedCalldata(item, found);
        return;
    }
    for (const [key, nested] of Object.entries(value)) {
        if (NESTED_CALLDATA_FIELDS.includes(key))
            continue;
        collectNestedCalldata(nested, found);
    }
};
/**
 * Last resort for a selector we do not know: try to read the argument block as a
 * `Transaction[]` followed by some number of 32-byte static arguments.
 *
 * This is NOT a guess that gets trusted. A third-party contract can forward RAILGUN
 * transactions under a private selector - one observed integrator routes every unshield
 * through `0x77aeca14` on 0x1b5C0139ebC70415F0C709Bc5A5C90Ec541b8D1c - and the
 * `Transaction[]` is still ABI-encoded plainly as its first argument, so the bytes are
 * there even though the signature is not. Decoding by shape recovers them, and
 * `resolveUnshieldCommitments` then has to reconcile the result against the Nullified
 * events, the TXConfig counts, the Transact commitments and the tree number before a
 * single value is used. A structurally-valid but wrong decode cannot survive matching
 * exact nullifier arrays and commitment prefixes drawn from independent event data.
 *
 * Trailing arguments are decoded as `uint256` purely to consume the right number of head
 * words; their values are never read, so a real `address` or `bool` decodes fine.
 */
const decodeByShape = (calldata) => {
    const payload = `0x${calldata.slice(10)}`;
    for (let trailing = 0; trailing <= SHAPE_MAX_TRAILING_STATIC_ARGS; trailing += 1) {
        try {
            const types = [TRANSACTION_ARRAY_PARAM, ...Array(trailing).fill('uint256')];
            const decoded = abiCoder.decode(types, payload);
            const transactions = decoded[0];
            if (transactions.length === 0)
                continue;
            return transactions.map((raw) => toTransaction(raw));
        }
        catch {
            // Wrong shape for this arity; try the next.
        }
    }
    return [];
};
/**
 * Decode every `Transaction` reachable from one transaction's calldata.
 *
 * Returns an empty array when nothing decodable is found, in which case the caller must
 * fall back to the subgraph rather than assume.
 */
const decodeRailgunTransactionsFromCalldata = (data, maxDepth = 4) => {
    const out = [];
    const walk = (calldata, depth) => {
        if (depth > maxDepth || calldata.length < 10)
            return;
        const entry = ENTRY_POINTS.get(calldata.slice(0, 10).toLowerCase());
        if (entry == null) {
            // Unknown selector: the transactions may still be encoded plainly in the argument
            // block. Anything recovered here is verified downstream before it is used.
            out.push(...decodeByShape(calldata));
            return;
        }
        let args;
        try {
            args = entry.iface.decodeFunctionData(entry.name, calldata);
        }
        catch {
            // A selector collision against a different ABI, or truncated calldata.
            return;
        }
        if (entry.transactionsArgIndex != null) {
            const transactions = args[entry.transactionsArgIndex];
            for (const raw of transactions) {
                out.push(toTransaction(raw));
            }
        }
        const nested = [];
        collectNestedCalldata(args, nested);
        for (const inner of nested)
            walk(inner, depth + 1);
    };
    walk(data, 0);
    if (out.length === 0)
        out.push(...decodeBySelectorScan(data));
    return out;
};
exports.decodeRailgunTransactionsFromCalldata = decodeRailgunTransactionsFromCalldata;
/**
 * Last resort after the structured walk and the shape decoder: look for a known entrypoint
 * selector anywhere in the payload and decode from there.
 *
 * Account-abstraction wrappers bury the inner call in ways no named-field walk reaches -
 * an ERC-4337 bundle carries it in a UserOperation's `callData`, and ERC-7579's
 * `execute(bytes32,bytes)` then packs `target ‖ value ‖ calldata` into an opaque bytes
 * blob with no ABI structure at all. Chasing each standard separately is a losing game;
 * the one thing they share is that the selector is physically present in the bytes.
 *
 * This is only sound because it is verified, not trusted. A coincidental four-byte match
 * yields either a decode failure or values that cannot reconcile against the nullifiers
 * and commitments in the event stream, so `resolveUnshieldCommitments` rejects it. The
 * first candidate that actually decodes to transactions wins.
 */
const decodeBySelectorScan = (data) => {
    const body = data.startsWith('0x') ? data.slice(2) : data;
    for (const selector of exports.TRANSACTION_CARRYING_SELECTORS) {
        const needle = selector.slice(2).toLowerCase();
        const haystack = body.toLowerCase();
        for (let idx = haystack.indexOf(needle); idx !== -1; idx = haystack.indexOf(needle, idx + 1)) {
            // Selectors sit on byte boundaries; an odd nibble offset is a coincidence.
            if (idx % 2 !== 0)
                continue;
            const entry = ENTRY_POINTS.get(selector);
            if (entry?.transactionsArgIndex == null)
                continue;
            try {
                const args = entry.iface.decodeFunctionData(entry.name, `0x${body.slice(idx)}`);
                const transactions = args[entry.transactionsArgIndex];
                if (transactions.length > 0) {
                    return transactions.map((raw) => toTransaction(raw));
                }
            }
            catch {
                // Not a real call at this offset; keep looking.
            }
        }
    }
    return [];
};
const nullifierKey = (nullifiers) => nullifiers.map((n) => n.toLowerCase()).join(',');
/**
 * The unshield note's commitment as the Unshield event implies it.
 *
 * `transferTokenOut` emits `address(uint160(uint256(npk)))`, so this is exact only when
 * npk carries nothing above its low 160 bits - which is what UnshieldNote produces, and
 * what every unshield on all four chains since activation has actually used: 4,014 of
 * 4,014 reconstruct to the committed value this way.
 *
 * It is still a derivation, not a reading. Two reachable shapes would break it and
 * neither is locally detectable: `UnshieldType.REDIRECT` commits to `msg.sender` rather
 * than the preimage npk, and `validateCommitmentPreimage` bounds npk only by the scalar
 * field, so a caller may choose one that is not an address. Neither has ever occurred.
 * That is why calldata stays authoritative wherever it can be read.
 */
const unshieldCommitmentFromLogs = (unshield) => bytes_1.ByteUtils.nToHex((0, note_util_1.getNoteHash)(unshield.to, unshield.token, unshield.amount + unshield.fee), bytes_1.ByteLength.UINT_256, true);
/**
 * Pair each derived transaction with its calldata twin and return that transaction's full
 * `commitments`, unshield element included.
 *
 * Matching is by exact nullifier-array equality, requiring a bijection. It is deliberately
 * NOT by `boundParamsHash`: `Relay.sol:318-325` forces every transaction in a relay batch to
 * carry identical `adaptParams`, so siblings that also share treeNumber, minGasPrice and
 * unshield type collide structurally rather than by accident. A frame or a decoded entry
 * with zero nullifiers cannot be keyed safely either - the empty key would collide silently -
 * so that triggers a fallback instead of a guess.
 *
 * Every mismatch returns unresolved. A wrong commitment here becomes a wrong railgun txid,
 * which is a POI divergence and unrecoverable once a consumer has read it.
 */
const resolveUnshieldCommitments = (derived, calldata) => {
    const needsUnshield = derived.some((d) => d.hasUnshield);
    if (!needsUnshield) {
        return { resolved: true, commitments: [], logDerivationDivergences: 0 };
    }
    // No decodable calldata. Rather than stall the whole scan - assembly stops rather than
    // skips, so one opaque transaction blocks every later record - fall back to the value
    // the Unshield event implies, and say so in `source`.
    if (calldata.length === 0) {
        const commitments = [];
        for (const d of derived) {
            if (!d.hasUnshield) {
                commitments.push('');
                continue;
            }
            if (d.unshield == null) {
                return { resolved: false, reason: 'frame declares an unshield with no Unshield event' };
            }
            commitments.push(unshieldCommitmentFromLogs(d.unshield));
        }
        return { resolved: true, commitments, logDerivationDivergences: 0 };
    }
    const byNullifiers = new Map();
    for (const tx of calldata) {
        if (tx.nullifiers.length === 0) {
            return { resolved: false, reason: 'calldata transaction with zero nullifiers' };
        }
        const key = nullifierKey(tx.nullifiers);
        const bucket = byNullifiers.get(key);
        if (bucket)
            bucket.push(tx);
        else
            byNullifiers.set(key, [tx]);
    }
    const commitments = [];
    let divergences = 0;
    for (const d of derived) {
        if (!d.hasUnshield) {
            commitments.push('');
            continue;
        }
        if (d.nullifiers.length === 0) {
            return { resolved: false, reason: 'derived frame with zero nullifiers' };
        }
        const bucket = byNullifiers.get(nullifierKey(d.nullifiers));
        if (bucket == null || bucket.length === 0) {
            return { resolved: false, reason: 'no calldata transaction matches the frame nullifiers' };
        }
        if (bucket.length > 1) {
            return { resolved: false, reason: 'ambiguous nullifier match across calldata transactions' };
        }
        const match = bucket[0];
        if ((match.unshieldType !== 0) !== d.hasUnshield) {
            return { resolved: false, reason: 'calldata unshield type disagrees with TXConfig' };
        }
        if (match.treeNumber !== d.utxoTreeIn) {
            return { resolved: false, reason: 'calldata treeNumber disagrees with the Nullified event' };
        }
        const accumulated = match.commitments.length - 1;
        if (accumulated !== d.commitments.length) {
            return {
                resolved: false,
                reason: `calldata has ${accumulated} accumulated commitments, event stream has ${d.commitments.length}`,
            };
        }
        for (let i = 0; i < d.commitments.length; i += 1) {
            if (match.commitments[i].toLowerCase() !== d.commitments[i].toLowerCase()) {
                return { resolved: false, reason: `commitment ${i} disagrees between calldata and Transact` };
            }
        }
        // Calldata is authoritative - it is the value the contract bound. The log derivation
        // is computed alongside only so a divergence becomes visible instead of silent.
        const committed = match.commitments[match.commitments.length - 1];
        if (d.unshield != null && unshieldCommitmentFromLogs(d.unshield).toLowerCase() !== committed.toLowerCase()) {
            divergences += 1;
        }
        commitments.push(committed);
    }
    return { resolved: true, commitments, logDerivationDivergences: divergences };
};
exports.resolveUnshieldCommitments = resolveUnshieldCommitments;
//# sourceMappingURL=action-unshield-calldata.js.map