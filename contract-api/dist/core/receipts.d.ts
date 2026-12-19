export interface ReceiptLogLike {
    address: string;
    topics: readonly string[];
    data: string;
}
/**
 * Receipt shape deliberately widened for mutual assignability with minimal
 * consumer types (qrly's EvmReceipt uses readonly logs and `number | null`
 * status for pending receipts).
 */
export interface ReceiptLike {
    logs: readonly ReceiptLogLike[];
    status?: number | null | undefined;
}
export interface DonationQuery {
    /** The ERC-20 token contract. */
    token: string;
    /** The donation recipient. */
    to: string;
    /** Minimum acceptable amount (inclusive). */
    minAmount: bigint;
}
export interface DonationMatch {
    found: boolean;
    /** Total across all matching Transfer logs. */
    total: bigint;
    /** Indices of matching logs in the receipt. */
    logIndexes: number[];
}
/**
 * Scan a transaction receipt for ERC-20 Transfer legs matching the query.
 * Works for direct transfers, transferWithAuthorization executions, and
 * any wrapper depth (userOps, batches, deflators) — receipts are flat.
 * Native-value legs are NOT detectable here (no logs) — verify those from
 * tx.to/tx.value only when the tx is unwrapped.
 */
export declare function findDonationInReceipt(receipt: ReceiptLike, q: DonationQuery): DonationMatch;
