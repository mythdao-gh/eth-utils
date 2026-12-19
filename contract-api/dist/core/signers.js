/**
 * Arbitrary signers for smart contract wallets: the signer is any key type
 * (ECDSA, SLH-DSA, passkey-derived, Safe-owner compound, …) producing a
 * signature FOR a contract wallet; validity is checked ahead-of-time against
 * the contract's ERC-1271 `isValidSignature` before anything executes.
 */
import { Interface } from "ethers";
const IERC1271 = new Interface([
    "function isValidSignature(bytes32 hash, bytes signature) view returns (bytes4 magicValue)",
]);
const ERC1271_MAGIC = "0x1626ba7e";
/**
 * Ahead-of-time validity check: staticcall the contract's ERC-1271
 * isValidSignature. Returns false (never throws) on revert / wrong magic.
 */
export async function verifyContractSignature(provider, contract, hash, signature) {
    try {
        const data = IERC1271.encodeFunctionData("isValidSignature", [hash, signature]);
        const result = await provider.call({ to: contract, data });
        return result.toLowerCase().slice(0, 10) === ERC1271_MAGIC;
    }
    catch {
        return false;
    }
}
/**
 * Sign and check ahead-of-time: the signature is verified against the contract
 * BEFORE it is relied on (execution, submission, storage). Throws when invalid.
 */
export async function signAndVerify(signer, digest, publicClient) {
    const signature = await signer.sign(digest);
    const ok = await verifyContractSignature(publicClient, signer.address, digest, signature);
    if (!ok) {
        throw new Error(`signature rejected by ${signer.address}'s isValidSignature (checked ahead-of-time)`);
    }
    return signature;
}
