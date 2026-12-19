import type { Address, ContractCall, Hex } from "./types.js";
/** The canonical CREATE2 deployer proxy (same address on every EVM chain). Its
 *  `deploy(bytes)` treats the first 32 bytes of the input as the salt. */
export declare const CANONICAL_CREATE2_FACTORY: Address;
/** CREATE2 address math: keccak256(0xff ‖ deployer(20B, unpadded) ‖ salt(32B) ‖ keccak256(initCode))[12:].
 *  (ethers' getCreate2Address implements exactly this; golden-vector tested.) */
export declare function precomputeCreate2Address(deployer: Address, salt: Hex, initCode: Hex): Address;
export interface CounterfactualDeploySpec {
    /** The CREATE2 factory the deploy call targets. */
    factory: Address;
    salt: Hex;
    initCode: Hex;
    /** Factory calldata encoder. Default: the canonical deployer's convention
     *  (raw salt ‖ initCode as the call data). */
    encodeDeploy?: (salt: Hex, initCode: Hex) => Hex;
}
/**
 * The deployment expressed as a ContractCall. Spending semantics: the factory
 * call moves no ERC-20s, so tokens stay undeclared (`tokens` omitted — RAILGUN
 * contexts refuse undeclared ERC-20 flows but a bare contract call has none).
 */
export declare function deployCall(spec: CounterfactualDeploySpec): ContractCall;
/**
 * Prepend the deployment to a call list; returns the precomputed address for
 * use in the remaining calls. The deployment and its consumers land in ONE
 * atomic execution — no intermediate "deploy, wait, then use" round trip.
 */
export declare function withCounterfactualDeploy(spec: CounterfactualDeploySpec, calls: ContractCall[]): {
    address: Address;
    calls: ContractCall[];
};
