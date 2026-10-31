// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AuthCore} from "./AuthCore.sol";

/// AuthToken — the EIP-3009-shaped authorization surface for ERC20s
/// (utils PLAN §2.2). The authorized paths and the direct paths share the
/// token's internal state-transition hooks; verification is
/// SignatureChecker-uniform (EOA ecrecover and smart-account ERC-1271 use
/// the same digest).
///
/// Typehashes match EIP-3009's canonical structs so USDC-style tooling
/// recognizes them.
abstract contract AuthToken is AuthCore {
    bytes32 public constant TRANSFER_AUTH_TYPEHASH =
        keccak256("TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)");
    bytes32 public constant RECEIVE_AUTH_TYPEHASH =
        keccak256("ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)");
    bytes32 public constant APPROVE_AUTH_TYPEHASH =
        keccak256("ApproveWithAuthorization(address from,address spender,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)");

    /// Authorized transfer: anyone may submit (gas-relayer friendly).
    function transferWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata sig
    ) external {
        _authorize(
            from,
            keccak256(abi.encode(TRANSFER_AUTH_TYPEHASH, from, to, value, validAfter, validBefore, nonce)),
            validAfter,
            validBefore,
            nonce,
            sig
        );
        _authTransfer(from, to, value);
    }

    /// Payee-called transfer: `to` must submit — no frontrunning the auth.
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata sig
    ) external {
        require(to == msg.sender, "auth: caller is not the payee");
        _authorize(
            from,
            keccak256(abi.encode(RECEIVE_AUTH_TYPEHASH, from, to, value, validAfter, validBefore, nonce)),
            validAfter,
            validBefore,
            nonce,
            sig
        );
        _authTransfer(from, to, value);
    }

    /// Authorized approval.
    function approveWithAuthorization(
        address from,
        address spender,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata sig
    ) external {
        _authorize(
            from,
            keccak256(abi.encode(APPROVE_AUTH_TYPEHASH, from, spender, value, validAfter, validBefore, nonce)),
            validAfter,
            validBefore,
            nonce,
            sig
        );
        _authApprove(from, spender, value);
    }

    /// The token's transfer logic, authorized-path entry. Implementations
    /// must apply exactly the direct path's semantics (fakeable routes its
    /// proportional move through here).
    function _authTransfer(address from, address to, uint256 value) internal virtual;

    /// The token's approve logic, authorized-path entry.
    function _authApprove(address from, address spender, uint256 value) internal virtual;
}
