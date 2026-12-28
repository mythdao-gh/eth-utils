#!/usr/bin/env bash
# utils monorepo gate: every workspace package's suite.
set -euo pipefail
cd "$(dirname "$0")/.."
echo "== contract-api"; (cd contract-api && npm test)
echo "== private-rail"; (cd private-rail && npm test)
echo "== batchcalls cargo"; (cd batchcalls && cargo test --workspace)
echo "== batchcalls forge"; (cd batchcalls/solidity && forge test)
echo "== batchcalls js"; (cd batchcalls/js && node --test test/)
echo "== auth forge"; (cd auth && forge test)
echo "== account forge"; (cd account && forge test)
echo "== governance forge"; (cd governance && forge test)
echo "== governance js"; (cd governance/js && node --test test-read.mjs)
echo "== wots forge"; (cd wots && forge test)
echo "== wots js"; (cd wots/js && node --test test/)
echo "== wots rust"; (cd wots/rust && cargo test)
echo "== attest forge"; (cd attest && forge test)
echo "== attest js"; (cd attest/js && node --test test/)
echo "== attest rust"; (cd attest/rust && cargo test -p myth-attest)
