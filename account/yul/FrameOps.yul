// EIP-8141 intrinsic opcode implementations, compiled as pure Yul (Solidity
// rejects `verbatim`), to be embedded as bytecode when solc/revm support the
// frame opcodes. Deployed on an 8141 fork and set as the account's op seam:
//   account.setOps(FRAME_OPS_ADDRESS)
//
// Function selectors (first 4 bytes of calldata):
//   approve(uint256 offset, uint256 length, uint256 scope)   -> 0x...   (0xaa)
//   txparam(uint256 param)                                    -> 0xb0
//   frameparam(uint256 frameIndex, uint256 param)             -> 0xb3
//   framedataload(uint256 frameIndex, uint256 offset)         -> 0xb1
//   hasclaim(uint256 verifier, uint256 offset, uint256 length) -> 0xb4
//
// Note: this file is a template. Build it with a Yul-capable solc and replace
// the selectors with the real ABI selectors once the opcodes are live.

object "FrameOps" {
    code {
        datacopy(0, dataoffset("runtime"), datasize("runtime"))
        return(0, datasize("runtime"))
    }
    object "runtime" {
        code {
            let sel := shr(224, calldataload(0))

            // approve(offset, length, scope): stack top-0 offset, top-1 length, top-2 scope
            if eq(sel, 0x00000001) {
                let offset := calldataload(4)
                let length := calldataload(36)
                let scope := calldataload(68)
                verbatim_3i_0o(hex"aa", offset, length, scope)
            }

            // txparam(param)
            if eq(sel, 0x00000002) {
                let param := calldataload(4)
                let r := verbatim_1i_1o(hex"b0", param)
                mstore(0, r)
                return(0, 32)
            }

            // framedataload(frameIndex, offset)
            if eq(sel, 0x00000003) {
                let frameIndex := calldataload(4)
                let offset := calldataload(36)
                let r := verbatim_2i_1o(hex"b1", frameIndex, offset)
                mstore(0, r)
                return(0, 32)
            }

            // frameparam(frameIndex, param)
            if eq(sel, 0x00000004) {
                let frameIndex := calldataload(4)
                let param := calldataload(36)
                let r := verbatim_2i_1o(hex"b3", frameIndex, param)
                mstore(0, r)
                return(0, 32)
            }

            // hasclaim(verifier, offset, length)
            if eq(sel, 0x00000005) {
                let verifier := calldataload(4)
                let offset := calldataload(36)
                let length := calldataload(68)
                let r := verbatim_3i_1o(hex"b4", verifier, offset, length)
                mstore(0, r)
                return(0, 32)
            }

            revert(0, 0)
        }
    }
}
