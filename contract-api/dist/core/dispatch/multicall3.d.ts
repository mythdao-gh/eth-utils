import type { Address, Hex } from "../types.js";
export declare const ADDRESS: Address;
export declare const ABI: readonly [{
    readonly type: "function";
    readonly name: "aggregate3";
    readonly stateMutability: "payable";
    readonly inputs: readonly [{
        readonly name: "calls";
        readonly type: "tuple[]";
        readonly components: readonly [{
            readonly name: "target";
            readonly type: "address";
        }, {
            readonly name: "allowFailure";
            readonly type: "bool";
        }, {
            readonly name: "callData";
            readonly type: "bytes";
        }];
    }];
    readonly outputs: readonly [{
        readonly name: "returnData";
        readonly type: "tuple[]";
        readonly components: readonly [{
            readonly name: "success";
            readonly type: "bool";
        }, {
            readonly name: "returnData";
            readonly type: "bytes";
        }];
    }];
}];
/** Delegatecall-safe: this service is stateless/self-contained, so wallets batch
 *  by delegatecalling it (calls then execute with msg.sender = the wallet — e.g.
 *  wallet.delegate(ADDRESS, multicall3.aggregate3(calls).data)). */
export declare const DELEGATE_SAFE = true;
/** Typed dispatch for the multicall3 public service at ADDRESS. */
export declare const multicall3: {
    /** payable — aggregate3(tuple[]) */
    readonly aggregate3: (calls: {
        target: `0x${string}`;
        allowFailure: boolean;
        callData: `0x${string}`;
    }[]) => {
        readonly to: `0x${string}`;
        readonly data: Hex;
    };
    readonly decodeAggregate3: (data: `0x${string}`) => {
        success: boolean;
        returnData: `0x${string}`;
    }[];
};
