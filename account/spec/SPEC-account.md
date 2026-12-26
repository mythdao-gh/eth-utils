# SPEC-account — the user-mutable smart account shell

Version 1. Normative. A self-contained description: reimplement the shell and a
backend from this document alone.

## 1. The shell

The account is a thin contract with a fixed set of entrypoint selectors. It
implements none of them itself — each is `delegatecall`ed into the
implementation address stored in one slot (`backend`), so the backend runs
**as the account** (same `ADDRESS`, same storage, same balance). This is what
EIP-8141's `APPROVE` requires (`ADDRESS == resolved_target`) and what makes a
backend swap cost one storage write.

Entrypoints (must exist on the shell; the backend supplies the behaviour):

| selector | purpose |
|---|---|
| `verify(bytes) → uint8` | EIP-8141 / ERC-8286 frame validation |
| `validateUserOp(bytes,bytes32,uint256) → uint256` | ERC-4337 validation |
| `execute(bytes32,bytes)` | ERC-7579 execution |
| `executeFromExecutor(bytes32,bytes) → bytes[]` | ERC-7579 executor path |

The shell also owns the component surfaces (module config, delegation,
supports* queries) that are *not* delegated, because they are shared across
backends.

## 2. The backend slot (user-mutable)

One storage field (ERC-7201 namespaced):

```
backend        address   the validation backend implementation
entryPoint     address   ERC-4337 entry point (0 for frames-only)
ops            address   the EIP-8141 opcode seam (IFrameOps)
locked         uint256   reentrancy guard
nonce          uint256   account action nonce
```

Rules:

- The slot is written **only** by `setBackend(next)` called by the account
  itself (`msg.sender == address(this)`). In frames mode that is a validated
  SENDER frame through `execute`; in 4337 mode a validated UserOperation. There
  is no owner and no bare-external setter.
- `next != 0`. An event `BackendSwitched(prev, next)` is emitted so indexers can
  re-derive which backend validates the account.
- A switch preserves address, balance, storage, installed modules and grants.

Two backends ship:

- `Erc4337Backend` — `validateUserOp` calls an installed type-1 validator
  (`validateUserOp(validatorData, userOpHash)`); `execute` runs the shared
  execution library.
- `FramesBackend` — `verify` implements the ERC-8286 flow (below).

A backend declares `backendVersion()`, `supportsApprovalMode(uint8)` and
`executionRoute()`.

## 3. The ERC-8286 frames flow (`FramesBackend.verify`)

Input: `abi.encode(address validator, bytes validatorData)`.

1. Read `frameIndex = TXPARAM(0x0A)`; the frame's mode must be `VERIFY` (1) and
   its resolved target must be the account — otherwise revert.
2. `allowedScope = FRAMEPARAM(frameIndex, 0x06)`.
3. The validator must be an **installed module of type 11** (ERC-8286 frame
   validator). STATICCALL `validateFrame(validatorData) → uint8 approvalMode`.
4. `approvalMode &= allowedScope & 0x3`.
5. Policy over the transaction's SENDER frames (via the seam):
   - if the execution bit is set and the account is contract-dispatched
     (`executionRoute() == 0x01`), every SENDER frame must resolve to the
     account itself; otherwise clear the execution bit;
   - every presented SENDER-frame execution mode (`callType 0x02/0x03`,
     `execType 0x00/0x01`) must be supported by `supportsExecutionMode`, else
     clear the execution bit.
6. If the result is `APPROVE_NONE` (0), revert (the frame reverts, invalidating
   the transaction). Otherwise emit `APPROVE(scope)` **once**, with the account
   as `ADDRESS`.

Limits, from EIP-8141 §"Default code"/"APPROVE": a module reached by STATICCALL
cannot call `APPROVE`; only the account (the code it delegatecalls) can. The
backend therefore delegatecalls the opcode seam rather than calling it.

## 4. The opcode seam (IFrameOps)

All EIP-8141 opcodes go through one interface address (`ops` on the account):

```
approve(offset, length, scope)            // 0xaa
txparam(param) → uint256                  // 0xb0
frameparam(frameIndex, param) → uint256   // 0xb3
framedataload(frameIndex, offset) → bytes32 // 0xb1
hasclaim(verifier, offset, length) → uint256 // 0xb4
```

- On an 8141 fork the seam is the intrinsic implementation, compiled from pure
  Yul (`yul/FrameOps.yul`; Solidity rejects `verbatim`) and embedded as bytes.
- On stock EVM the seam is `MockFrameOps`, a storage-backed stand-in whose
  `approve` emits `Approved(offset, length, scope)`.
- The frames backend's logic is identical for both.

## 5. Rules a backend must never break

- `msg.sender == ENTRY_POINT` (0xaa) is **not** authorization: a DEFAULT frame
  can call any contract with that caller. Authenticate by the account's own
  state (installed modules, its own `address(this)`), never by caller identity
  alone.
- `execute` must not be callable by a bare external caller; only the account
  itself (or a validated EntryPoint on the 4337 backend).
- `setBackend` is account-only and validated by the *current* backend.

## 6. Vectors

The tier-1 vector set (see `test/Account.t.sol`) asserts the same logical
authorization outcome for both backends: a good signature validates
(`validateUserOp == 0`; `verify` returns the granted mode), a bad signature
grants nothing, a missing validator refuses, and a cross-target SENDER frame
clears the execution bit under the contract route.
