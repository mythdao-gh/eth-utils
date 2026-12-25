"use strict";
/**
 * Reconstructs RAILGUN transactions from the V2 event log stream alone.
 *
 * Before the `Action` event, a transaction's nullifiers, commitments and bound params
 * could only be recovered by decoding `transact()` calldata out of a call trace, which
 * needs `debug_trace*` from the RPC. No engine RPC path has that, which is why the V2 TXID
 * merkletree has only ever been buildable from the subgraph. `Action` carries the
 * per-transaction shape directly, so the same records can be built from logs:
 *
 *   event Action(address caller, TXConfig[] txconfigs);
 *   struct TXConfig {
 *     uint32  nullifiersCount;
 *     uint32  commitmentsCount;   // EXCLUDES the unshield commitment
 *     bool    hasUnshield;
 *     bytes32 boundParamsHash;
 *   }
 *
 * Log order within one `transact()` call-frame, guaranteed by RailgunSmartWallet.sol and
 * asserted by its own tests (`Nullified` is events[0], `Action` is events[1]):
 *
 *   [ Nullified x N, Action, (Unshield | nested frame)*, Transact? ]
 *
 * `shield()` emits `Action(caller, [])` as its first log - an empty txconfigs array marks
 * a shield frame, which produces no transaction records.
 *
 * `Transact` is emitted only `if (commitments.length > 0)`, so a frame whose transactions
 * are all unshield-only emits none and therefore has no output tree position.
 *
 * A called contract may re-enter RAILGUN, nesting a whole frame inside the parent's
 * post-`Action` window. A child always completes before the parent resumes, so the
 * innermost open frame is always the correct owner of the next `Unshield` / `Transact`.
 *
 * This module speaks only plain values - no ethers types, no database types - so it can be
 * exercised directly from hand-written log fixtures. Decoding lives in V2-events.ts and
 * assembly of the engine's RailgunTransactionV2 lives in its caller.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.deriveTransactionsFromActionLogs = void 0;
/**
 * A mis-segmented frame writes wrong nullifiers, commitments or tree positions into a real
 * railgun txid. That is a POI divergence, and it is unrecoverable once a consumer has read
 * it - whereas a stalled scan is not. Every ambiguity therefore throws.
 */
// Annotated on the variable, not the arrow: TypeScript only applies never-returning
// control-flow narrowing to a `const` whose declared type says it returns `never`.
// Without the annotation, callers below still see the checked value as possibly-undefined.
const fail = (message) => {
    throw new Error(`Action log stream: ${message}`);
};
/**
 * Derive every RAILGUN transaction in one EVM transaction from its RAILGUN logs.
 *
 * `logs` must be that EVM transaction's logs emitted by the RAILGUN proxy, in log-index
 * order, already decoded. Logs from any other contract must be filtered out first.
 */
const deriveTransactionsFromActionLogs = (logs) => {
    const ordered = [...logs].sort((a, b) => a.logIndex - b.logIndex);
    const derived = [];
    const stack = [];
    let pendingNullified = [];
    let frameOrdinal = 0;
    let recordIndex = 0;
    const emit = (frame) => {
        // Commitments are sliced out of the frame's own Transact event at a running offset;
        // commitmentsCount excludes the unshield, which is exactly what the event accumulates.
        let offset = 0;
        frame.txconfigs.forEach((cfg, i) => {
            const nullified = frame.nullified[i];
            const commitments = frame.transact
                ? frame.transact.hashes.slice(offset, offset + cfg.commitmentsCount)
                : [];
            if (frame.transact && commitments.length !== cfg.commitmentsCount) {
                fail(`frame ${frame.frameOrdinal} transaction ${i} wants ${cfg.commitmentsCount} ` +
                    `commitments but the Transact event only has ${commitments.length} left`);
            }
            derived.push({
                frameOrdinal: frame.frameOrdinal,
                recordIndex: frame.recordBase + i,
                caller: frame.caller,
                nullifiers: nullified.nullifiers,
                utxoTreeIn: nullified.treeNumber,
                boundParamsHash: cfg.boundParamsHash,
                hasUnshield: cfg.hasUnshield,
                commitments,
                utxoTreeOut: frame.transact ? frame.transact.treeNumber : undefined,
                utxoBatchStartPositionOut: frame.transact
                    ? frame.transact.startPosition + offset
                    : undefined,
                unshield: cfg.hasUnshield ? frame.unshields.get(i) : undefined,
            });
            offset += cfg.commitmentsCount;
        });
        if (frame.transact && offset !== frame.transact.hashes.length) {
            fail(`frame ${frame.frameOrdinal} consumed ${offset} of ${frame.transact.hashes.length} ` +
                `commitments in its Transact event`);
        }
    };
    const close = (frame) => {
        if (frame.pendingUnshieldSlots.length > 0) {
            fail(`frame ${frame.frameOrdinal} closed with ${frame.pendingUnshieldSlots.length} ` +
                `unshield(s) never emitted`);
        }
        emit(frame);
    };
    for (const log of ordered) {
        switch (log.kind) {
            case 'nullified':
                pendingNullified.push({ treeNumber: log.treeNumber, nullifiers: log.nullifiers });
                break;
            case 'action': {
                if (log.txconfigs.length === 0) {
                    // shield(): emitted before its Shield event, and never preceded by Nullified.
                    if (pendingNullified.length > 0) {
                        fail(`shield Action at log ${log.logIndex} preceded by ${pendingNullified.length} Nullified event(s)`);
                    }
                    break;
                }
                if (pendingNullified.length !== log.txconfigs.length) {
                    fail(`Action at log ${log.logIndex} declares ${log.txconfigs.length} transaction(s) ` +
                        `but ${pendingNullified.length} Nullified event(s) precede it`);
                }
                log.txconfigs.forEach((cfg, i) => {
                    if (pendingNullified[i].nullifiers.length !== cfg.nullifiersCount) {
                        fail(`Action at log ${log.logIndex} transaction ${i} declares ${cfg.nullifiersCount} ` +
                            `nullifier(s) but its Nullified event carries ${pendingNullified[i].nullifiers.length}`);
                    }
                });
                stack.push({
                    frameOrdinal: frameOrdinal,
                    recordBase: recordIndex,
                    caller: log.caller,
                    txconfigs: log.txconfigs,
                    nullified: pendingNullified,
                    pendingUnshieldSlots: log.txconfigs.flatMap((c, i) => (c.hasUnshield ? [i] : [])),
                    unshields: new Map(),
                    expectsTransact: log.txconfigs.some((c) => c.commitmentsCount > 0),
                    transact: undefined,
                });
                frameOrdinal += 1;
                recordIndex += log.txconfigs.length;
                pendingNullified = [];
                break;
            }
            case 'unshield': {
                // A child frame finishes before its parent resumes, so walk outward past any frame
                // that has no unshield left to fill.
                let owner;
                for (let i = stack.length - 1; i >= 0; i -= 1) {
                    if (stack[i].pendingUnshieldSlots.length > 0) {
                        owner = stack[i];
                        break;
                    }
                }
                if (!owner) {
                    fail(`Unshield at log ${log.logIndex} has no open frame expecting one`);
                }
                // shift() is typed `T | undefined` however narrow `owner` is - the length check
                // above is what guarantees an element, and the type system cannot see it.
                const slot = owner.pendingUnshieldSlots.shift();
                owner.unshields.set(slot, {
                    to: log.to,
                    token: log.token,
                    amount: log.amount,
                    fee: log.fee,
                });
                break;
            }
            case 'transact': {
                let ownerIndex = -1;
                for (let i = stack.length - 1; i >= 0; i -= 1) {
                    if (stack[i].expectsTransact && stack[i].transact === undefined) {
                        ownerIndex = i;
                        break;
                    }
                }
                if (ownerIndex === -1) {
                    fail(`Transact at log ${log.logIndex} has no open frame expecting one`);
                }
                const owner = stack[ownerIndex];
                owner.transact = {
                    treeNumber: log.treeNumber,
                    startPosition: log.startPosition,
                    hashes: log.hashes,
                };
                // Everything opened after the owner must already be complete; a nested frame that
                // emitted no Transact of its own closes here, in the order it executed.
                const closing = stack.splice(ownerIndex);
                for (const frame of closing.slice(1)) {
                    close(frame);
                }
                close(owner);
                break;
            }
        }
    }
    // Frames that never emitted a Transact (all transactions unshield-only) close at the end.
    for (const frame of stack) {
        if (frame.expectsTransact) {
            fail(`frame ${frame.frameOrdinal} expected a Transact event that never arrived`);
        }
        close(frame);
    }
    if (pendingNullified.length > 0) {
        fail(`${pendingNullified.length} Nullified event(s) not followed by an Action`);
    }
    // Emission follows execution order (a nested frame completes before its parent), but
    // consumers want canonical record order; recordIndex already encodes it.
    return derived.sort((a, b) => a.recordIndex - b.recordIndex);
};
exports.deriveTransactionsFromActionLogs = deriveTransactionsFromActionLogs;
//# sourceMappingURL=action-frames.js.map