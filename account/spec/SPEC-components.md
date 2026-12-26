# SPEC-components — shared smart-account components

Version 1. Each component is its own unit (ERC-7201 storage namespace, an
interface, vectors). An account composes them; a new account kind supplies an
adapter, not a fork.

## 1. ModuleManager (ERC-7579)

- `install(moduleTypeId, module, initData)`: module must answer
  `isModuleType(moduleTypeId) == true`; calls `onInstall(initData)`.
- `uninstall(...)`: removes, calls `onUninstall(deInitData)`.
- Types: 1 validator, 2 executor, 4 hook, 6 fallback, **11 frame validator**
  (ERC-8286).
- Install/uninstall are account-authorized (account itself or the 4337 entry
  point), never permissionless.
- Storage: ERC-7201 `mythdao.account.modules.v1`.

## 2. Validators (one module, two backends)

A validator implements both ERC-7579 type 1 (`validateUserOp`) and ERC-8286
type 11 (`validateFrame`), so a backend switch never re-installs validators.
`onInstall/onUninstall` are no-ops unless configured.

Default envelope: `abi.encode(bytes32 digest, bytes signature)`.
`validateFrame` returns an approval mode (`0x3` on success, `0` on failure);
`validateUserOp` returns `0` on success, `1` on failure.

Shipped validators: `EcdsaValidator` (secp256k1 signer),
`WotsCFrameValidator` (rotating WOTS+C key; rotation happens in an executed
frame because VERIFY is static), `Erc1271Validator` (any 1271 signer).

## 3. ExecutionLib (ERC-7579 execution)

`execute(mode, executionData)`:
- mode byte 0 = callType (`0x00` single, `0x01` batch), byte 1 = execType
  (`0x00` revert-all, `0x01` try); upper bytes must be zero.
- single: `abi.decode(data, (address,uint256,bytes))`
- batch: `abi.decode(data, (address[],uint256[],bytes[]))`

## 4. ERC-7710 delegation

- Account side (`DelegationLib`): `grantNativeTransfer(session, recipient, cap,
  expiry)` (cap ≤ 30 days), `revokeNativeTransfer(id)`,
  `revokeAllNativeTransfers()` (epoch invalidation). Storage: ERC-7201
  `mythdao.account.delegation.v1`.
- Manager side (`DelegationManager`): `redeemDelegations(contexts, modes,
  executions)`; context = `abi.encode(account, grantId)`; the manager is
  installed on the account as a type-2 executor, so the account authenticates
  `redeemFromManager` by installation. The manager is stateless; grant state is
  the account's.
- Single mode: `abi.encodePacked(recipient, uint256 value)` (52 bytes).
- Over-cap, expired, wrong session and revoked grants revert.

## 5. Hooks and payment (reserved)

- Hooks: ERC-7579 type 4 `preCheck`/`postCheck` around execution.
- Payment: `APPROVE_PAYMENT` sets `payer`; sponsorship is a VERIFY-frame
  decision, kept out of the account.
