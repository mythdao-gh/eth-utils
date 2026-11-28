#!/usr/bin/env node
import { runSidecar } from "./sidecar.js";
runSidecar().catch((e) => { console.error(e); process.exit(1); });
