# utils — split into per-package repos (2026-12-28)

**This repo's packages have moved to their own repositories under
`github.com/mythdao-gh`.** Each was split with `git filter-repo` (full history
preserved) and made standalone (its own `lib/` submodules, remappings, and
lockfile). Nothing in `eth/utils` is consumed any more — see the table below.

| was in `eth/utils/` | now |
|---|---|
| `account/` | [mythdao-gh/account](https://github.com/mythdao-gh/account) |
| `attest/` | [mythdao-gh/attest](https://github.com/mythdao-gh/attest) |
| `auth/` | [mythdao-gh/auth](https://github.com/mythdao-gh/auth) |
| `batchcalls/` | [mythdao-gh/batchcalls](https://github.com/mythdao-gh/batchcalls) |
| `contract-api/` | [mythdao-gh/contract-api](https://github.com/mythdao-gh/contract-api) |
| `encoding/` | [mythdao-gh/encoding](https://github.com/mythdao-gh/encoding) |
| `extbuild/` | [mythdao-gh/extbuild](https://github.com/mythdao-gh/extbuild) |
| `flow/` | [mythdao-gh/flow](https://github.com/mythdao-gh/flow) |
| `governance/` | [mythdao-gh/governance](https://github.com/mythdao-gh/governance) |
| `guard/` | [mythdao-gh/guard](https://github.com/mythdao-gh/guard) |
| `launch/` | [mythdao-gh/launch](https://github.com/mythdao-gh/launch) |
| `private-rail/` | [mythdao-gh/private-rail](https://github.com/mythdao-gh/private-rail) |
| `railgun-vendor/` | [mythdao-gh/railgun-vendor](https://github.com/mythdao-gh/railgun-vendor) |
| `wots/` | [mythdao-gh/wots](https://github.com/mythdao-gh/wots) |
| `messaging/` | [mythdao-gh/messaging](https://github.com/mythdao-gh/messaging) (was already its own repo, ahead of this copy) |

## Dependency rule

Every `@mythdao/*` dependency is pinned to an **exact commit** of its own repo:

```json
"@mythdao/contract-api": "github:mythdao-gh/contract-api#<40-char-sha>"
```

No `github:mythdao-gh/eth-utils#<sha>&path:/<pkg>` subdirectory pins, no
sibling-path Foundry remappings, no `workspace:*` across packages. Foundry
consumers use a commit-pinned git submodule (`lib/governance`, `lib/auth`, ...)
plus a remapping to `lib/<pkg>/src/`.

## What remains here

- `LINK-OUTBOX.md`, `PLAN*.md` — the plans and coordination notes that were
  written while the packages lived here (historical).
- `scripts/gate.sh` — obsolete (its packages are gone); kept for reference.
- `pnpm-workspace.yaml`, `pnpm-lock.yaml` — obsolete; the workspace is empty.

This repo is kept as the historical record; new work happens in the per-package
repos.
