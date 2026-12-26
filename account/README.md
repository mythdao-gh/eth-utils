# @mythdao/account — user-mutable smart account shell

A thin account around pluggable parts: one backend slot (`FramesBackend` or
`Erc4337Backend`, switchable by a validated account action), plus shared
components (ERC-7579 modules, validators, execution, ERC-7710 delegation,
hooks). See `spec/SPEC-account.md` and `spec/SPEC-components.md`.

```
src/Account.sol             the shell (plain + proxy), entrypoints delegatecall
src/backends/FramesBackend.sol   ERC-8286 frames flow (delegatecall target)
src/backends/Erc4337Backend.sol  ERC-4337 flow       (delegatecall target)
src/components/ModuleManager.sol  ERC-7579 install/types
src/components/ExecutionLib.sol   execute / modes
src/components/DelegationLib.sol  ERC-7710 grant/revoke (account side)
src/delegation/DelegationManager.sol  ERC-7710 redeem side
src/validators/             Ecdsa, WotsC (rotating), Erc1271 (type 1 + 11)
src/frame/IFrameOps.sol     opcode seam + MockFrameOps (stock-Foundry tier)
yul/FrameOps.yul            the EIP-8141 intrinsics (pure Yul, `verbatim`)
src/AccountFactory.sol      permissionless deploys (plain + proxy)
test/                       23 forge tests (tier 1, stock Foundry)
```

## Test

```sh
forge test    # 23 tests, no fork needed
```

Tier 2 (real `APPROVE`/`TXPARAM` opcodes) needs a frame-transaction-capable
EVM (patched revm/Foundry, `--enable-frame-transactions`); the backend's logic
is identical with `MockFrameOps` here.
