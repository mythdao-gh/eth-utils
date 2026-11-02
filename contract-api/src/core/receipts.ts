/**
 * Wrapper-hash donation verification (M-5): a donation wrapped in a 4337
 * userOp, a batchcalls program, or a FlowDeflator execution produces a
 * WRAPPER transaction hash. Verification is receipt introspection: the
 * donation event appears in the wrapper tx's receipt at any call depth.
 * (token, to, minAmount) always come from the envelope — never from the
 * wrapper tx's to/data.
 */
import { id, getAddress } from "ethers";
import type { Address } from "./types.js";

const TRANSFER_TOPIC = id("Transfer(address,address,uint256)");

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
export function findDonationInReceipt(receipt: ReceiptLike, q: DonationQuery): DonationMatch {
  const token = getAddress(q.token).toLowerCase();
  const toPadded = "0x" + getAddress(q.to).toLowerCase().slice(2).padStart(64, "0");
  const logIndexes: number[] = [];
  let total = 0n;
  receipt.logs.forEach((log, i) => {
    if (log.address.toLowerCase() !== token) return;
    if (log.topics[0]?.toLowerCase() !== TRANSFER_TOPIC.toLowerCase()) return;
    if (log.topics.length < 3) return;
    if (log.topics[2]!.toLowerCase() !== toPadded) return;
    const value = BigInt(log.data === "0x" ? "0x0" : log.data);
    if (value <= 0n) return;
    logIndexes.push(i);
    total += value;
  });
  return { found: total >= q.minAmount, total, logIndexes };
}
