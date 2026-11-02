import { type FlowExpr } from "./index.cjs";
export interface EncodingContext {
    me: string;
    amounts?: Record<string, string | number | bigint>;
    signatures?: Map<number, string> | ((step: number) => string | undefined);
    now?: () => bigint;
}
/**
 * Encode a validated node to its byte form (0x-hex). $bytes → itself,
 * $concat → concatenation, $uint → zero-padded 32-byte word, $712 → the
 * EIP-712 digest (bytes32), $abi → calldata.
 */
export declare function encodeNode(node: FlowExpr, ctx: EncodingContext, where?: string): string;
export declare function encodeNodeBytes(node: FlowExpr, ctx: EncodingContext): Uint8Array;
/**
 * Wallet-side re-verification: re-encode template+substitutions and compare
 * against the to-be-signed/to-be-submitted bytes. Never throws.
 */
export declare function verifyEncoding(node: FlowExpr, ctx: EncodingContext, expected: string): boolean;
