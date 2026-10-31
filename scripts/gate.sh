#!/usr/bin/env bash
# utils monorepo gate: all three packages' suites.
set -euo pipefail
cd "$(dirname "$0")/.."
echo "== contract-api"; (cd contract-api && npm test)
echo "== batchcalls cargo"; (cd batchcalls && cargo test --workspace)
echo "== batchcalls forge"; (cd batchcalls/solidity && forge test)
echo "== batchcalls js"; (cd batchcalls/js && node --test test/)
echo "== auth forge"; (cd auth && forge test)
