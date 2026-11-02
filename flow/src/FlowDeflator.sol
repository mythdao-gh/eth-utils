// SPDX-License-Identifier: CC0-1.0
pragma solidity ^0.8.24;

import {SignatureChecker} from "openzeppelin-contracts/contracts/utils/cryptography/SignatureChecker.sol";

/**
 * FlowDeflator: executes a GKE1-I (inflated, typed-data-only) flow that a
 * user reviewed and signed as one EIP-712 document. The deflator
 * re-encodes every call from the DECLARED types + string values (never
 * trusting any pre-encoded blob), derives selectors from the method
 * strings, and executes atomically. Correspondence with the off-chain
 * inflators is pinned by the TS/Rust/forge differential vectors.
 *
 * Placeholder policy: the signed document must be fully bound — the only
 * placeholder honored on-chain is "<me>" (→ the verified signer). Any
 * other placeholder reverts: a must-review flow signs concrete values.
 *
 * Signature verification is SignatureChecker semantics, so smart accounts
 * (ERC-1271) work with no special-casing.
 */
contract FlowDeflator {
    struct InflatedArg {
        string abiType;
        string value;
    }
    struct InflatedStep {
        string kind; // "call" | "send" | "sign" | "await"
        string to;
        string method; // sighash form: "transfer(address,uint256)"
        string value; // decimal wei, "" for sign steps
        uint256 chainId; // 0 = "the executing chain" (single-chain envelopes only)
        InflatedArg[] args;
    }

    bytes32 public constant ARG_TYPEHASH = keccak256("InflatedArg(string abiType,string value)");
    bytes32 public constant STEP_TYPEHASH =
        keccak256("InflatedStep(string kind,string to,string method,string value,uint256 chainId,InflatedArg[] args)InflatedArg(string abiType,string value)");
    bytes32 public constant FLOW_TYPEHASH =
        keccak256(
            "InflatedFlow(bytes32 sourceHash,InflatedStep[] steps)InflatedArg(string abiType,string value)InflatedStep(string kind,string to,string method,string value,uint256 chainId,InflatedArg[] args)"
        );

    function domainSeparator() public view returns (bytes32) {
        return keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("GKE1-I InflatedFlow"),
                keccak256("1"),
                block.chainid,
                address(this)
            )
        );
    }

    function _stepHash(InflatedStep memory s) internal pure returns (bytes32) {
        bytes32[] memory argHashes = new bytes32[](s.args.length);
        for (uint256 i = 0; i < s.args.length; i++) {
            argHashes[i] = keccak256(abi.encode(ARG_TYPEHASH, keccak256(bytes(s.args[i].abiType)), keccak256(bytes(s.args[i].value))));
        }
        return keccak256(
            abi.encode(
                STEP_TYPEHASH,
                keccak256(bytes(s.kind)),
                keccak256(bytes(s.to)),
                keccak256(bytes(s.method)),
                keccak256(bytes(s.value)),
                s.chainId,
                keccak256(abi.encodePacked(argHashes))
            )
        );
    }

    /// The exact EIP-712 digest the user signs over the inflated flow.
    function flowDigest(bytes32 sourceHash, InflatedStep[] memory steps) public view returns (bytes32) {
        bytes32[] memory stepHashes = new bytes32[](steps.length);
        for (uint256 i = 0; i < steps.length; i++) stepHashes[i] = _stepHash(steps[i]);
        bytes32 structHash = keccak256(abi.encode(FLOW_TYPEHASH, sourceHash, keccak256(abi.encodePacked(stepHashes))));
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
    }

    /* --------------------------- string parsing --------------------------- */

    error PlaceholderNotBindable(string value);
    error BadValue(string abiType, string value);

    function _parseUint(string memory s) internal pure returns (uint256) {
        _rejectOtherPlaceholder(s);
        bytes memory b = bytes(s);
        if (b.length == 0) return 0;
        uint256 v = 0;
        for (uint256 i = 0; i < b.length; i++) {
            uint8 c = uint8(b[i]);
            require(c >= 48 && c <= 57, "bad decimal");
            v = v * 10 + (c - 48);
        }
        return v;
    }

    function _hexNibble(uint8 c) internal pure returns (uint8) {
        if (c >= 48 && c <= 57) return c - 48;
        if (c >= 97 && c <= 102) return c - 87;
        if (c >= 65 && c <= 70) return c - 55;
        revert("bad hex");
    }

    function _parseHex(string memory s) internal pure returns (bytes memory) {
        bytes memory b = bytes(s);
        require(b.length >= 2 && b[0] == "0" && b[1] == "x", "hex needs 0x");
        uint256 n = (b.length - 2) / 2;
        bytes memory out = new bytes(n);
        for (uint256 i = 0; i < n; i++) {
            out[i] = bytes1((_hexNibble(uint8(b[2 + i * 2])) << 4) | _hexNibble(uint8(b[3 + i * 2])));
        }
        return out;
    }

    function _parseAddress(string memory s, address me) internal pure returns (address) {
        if (keccak256(bytes(s)) == keccak256("<me>")) return me;
        _rejectOtherPlaceholder(s);
        bytes memory raw = _parseHex(s);
        require(raw.length == 20, "address needs 20 bytes");
        return address(uint160(bytes20(raw)));
    }

    function _rejectOtherPlaceholder(string memory s) internal pure {
        bytes memory b = bytes(s);
        if (b.length > 0 && b[0] == "<") revert PlaceholderNotBindable(s);
    }

    function _staticWord(string memory ty, string memory val, address me) internal pure returns (bytes32) {
        bytes32 tyh = keccak256(bytes(ty));
        if (tyh == keccak256("address")) return bytes32(uint256(uint160(_parseAddress(val, me))));
        if (_startsWith(ty, "uint")) return bytes32(_parseUint(val));
        if (tyh == keccak256("bool")) {
            if (keccak256(bytes(val)) == keccak256("true")) return bytes32(uint256(1));
            if (keccak256(bytes(val)) == keccak256("false")) return bytes32(0);
            revert BadValue(ty, val);
        }
        if (_startsWith(ty, "bytes") && bytes(ty).length > 5) {
            // bytesN — left-aligned in the word
            uint256 n = _parseUint(_substring(ty, 5, bytes(ty).length));
            bytes memory raw = _parseHex(val);
            require(raw.length == n && n >= 1 && n <= 32, "bytesN width");
            bytes32 w;
            assembly {
                w := mload(add(raw, 32))
            }
            return w >> (8 * (32 - n));
        }
        revert BadValue(ty, val);
    }

    function _isDynamic(string memory ty) internal pure returns (bool) {
        bytes32 tyh = keccak256(bytes(ty));
        return tyh == keccak256("bytes") || tyh == keccak256("string");
    }

    function _encodeDynamic(string memory ty, string memory val, address me) internal pure returns (bytes memory) {
        bytes32 tyh = keccak256(bytes(ty));
        if (tyh == keccak256("bytes")) {
            _rejectOtherPlaceholder(val);
            bytes memory raw = _parseHex(val);
            return bytes.concat(bytes32(raw.length), _padRight(raw));
        }
        if (tyh == keccak256("string")) {
            _rejectOtherPlaceholder(val);
            return bytes.concat(bytes32(bytes(val).length), _padRight(bytes(val)));
        }
        revert BadValue(ty, val);
    }

    function _padRight(bytes memory raw) internal pure returns (bytes memory) {
        uint256 padded = (raw.length + 31) / 32 * 32;
        bytes memory out = new bytes(padded);
        for (uint256 i = 0; i < raw.length; i++) out[i] = raw[i];
        return out;
    }

    function _startsWith(string memory s, string memory prefix) internal pure returns (bool) {
        bytes memory a = bytes(s);
        bytes memory p = bytes(prefix);
        if (a.length < p.length) return false;
        for (uint256 i = 0; i < p.length; i++) if (a[i] != p[i]) return false;
        return true;
    }

    function _substring(string memory s, uint256 from, uint256 to) internal pure returns (string memory) {
        bytes memory b = bytes(s);
        bytes memory out = new bytes(to - from);
        for (uint256 i = from; i < to; i++) out[i - from] = b[i];
        return string(out);
    }

    /* ------------------------------ deflate ------------------------------ */

    function _encodeCall(InflatedStep memory s, address me) internal pure returns (bytes memory data) {
        bytes memory method = bytes(s.method);
        require(method.length > 0, "call needs a method");
        bytes4 selector = bytes4(keccak256(method));
        uint256 n = s.args.length;
        bytes memory heads = new bytes(32 * n);
        bytes[] memory tails = new bytes[](n);
        uint256 tailLen = 0;
        for (uint256 i = 0; i < n; i++) {
            if (_isDynamic(s.args[i].abiType)) {
                tails[i] = _encodeDynamic(s.args[i].abiType, s.args[i].value, me);
                _writeWord(heads, 32 * i, bytes32(32 * n + tailLen));
                tailLen += tails[i].length;
            } else {
                _writeWord(heads, 32 * i, _staticWord(s.args[i].abiType, s.args[i].value, me));
            }
        }
        data = bytes.concat(selector, heads);
        for (uint256 i = 0; i < n; i++) if (tails[i].length > 0) data = bytes.concat(data, tails[i]);
    }

    function _writeWord(bytes memory heads, uint256 offset, bytes32 word) internal pure {
        assembly {
            mstore(add(add(heads, 32), offset), word)
        }
    }

    /**
     * Deflate: reconstruct the executable program from the inflated steps.
     * Sign steps are commitments only (their typed data is bound by the
     * envelope hash) — they produce a zeroed, skipped output slot.
     */
    function deflate(InflatedStep[] memory steps, address me)
        public
        view
        returns (address[] memory tos, bytes[] memory datas, uint256[] memory values)
    {
        tos = new address[](steps.length);
        datas = new bytes[](steps.length);
        values = new uint256[](steps.length);
        for (uint256 i = 0; i < steps.length; i++) {
            InflatedStep memory s = steps[i];
            // segment filtering: execute only this chain's steps (0 = single-chain)
            if (s.chainId != 0 && s.chainId != block.chainid) continue;
            bytes32 kind = keccak256(bytes(s.kind));
            if (kind == keccak256("call")) {
                tos[i] = _parseAddress(s.to, me);
                datas[i] = _encodeCall(s, me);
                values[i] = _parseUint(s.value);
            } else if (kind == keccak256("send")) {
                tos[i] = _parseAddress(s.to, me);
                values[i] = _parseUint(s.value);
            } else if (kind == keccak256("sign") || kind == keccak256("await")) {
                // off-chain: sign is a commitment; await is interpreter-side
            } else {
                revert("unknown step kind");
            }
        }
    }

    /**
     * Verify the signer's EIP-712 signature over the inflated flow, deflate
     * it (with <me> bound to the signer), and execute the call/send steps
     * atomically. Sign steps are not executed (their signatures were
     * collected off-chain and are embedded in the call args).
     */
    function executeInflated(bytes32 sourceHash, InflatedStep[] memory steps, address signer, bytes memory signature)
        external
        payable
        returns (bytes[] memory results)
    {
        require(
            SignatureChecker.isValidSignatureNow(signer, flowDigest(sourceHash, steps), signature),
            "bad flow signature"
        );
        (address[] memory tos, bytes[] memory datas, uint256[] memory values) = deflate(steps, signer);
        results = new bytes[](steps.length);
        for (uint256 i = 0; i < steps.length; i++) {
            bytes32 kind = keccak256(bytes(steps[i].kind));
            if (kind == keccak256("sign") || kind == keccak256("await")) continue;
            if (steps[i].chainId != 0 && steps[i].chainId != block.chainid) continue;
            (bool ok, bytes memory ret) = tos[i].call{value: values[i]}(datas[i]);
            if (!ok) {
                assembly {
                    revert(add(ret, 32), mload(ret))
                }
            }
            results[i] = ret;
        }
    }
}
