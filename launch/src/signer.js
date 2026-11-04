/**
 * Signer loading for autonomous launches. The mnemonic/key comes from the
 * environment or a hidden prompt — NEVER a CLI arg (shell history), never
 * logged. Only the derived address is printed.
 */
import { HDNodeWallet, Mnemonic, Wallet } from "ethers";
import { createInterface } from "node:readline";

/** Hidden-stdin prompt (echo off). */
function hiddenPrompt(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const origWrite = rl._writeToOutput;
    rl._writeToOutput = (s) => { if (!s.includes(question)) origWrite.call(rl, "*"); else origWrite.call(rl, question); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write("\n"); resolve(answer.trim()); });
  });
}

/**
 * Resolve the launch signer. Precedence: DEPLOY_KEY (raw hex) →
 * DEPLOY_MNEMONIC (BIP-39, account index DEPLOY_ACCOUNT_INDEX or 0) →
 * hidden prompts. Returns an UNCONNECTED wallet + provenance note.
 */
export async function loadSigner({ accountIndex } = {}) {
  const idx = accountIndex ?? Number(process.env.DEPLOY_ACCOUNT_INDEX ?? 0);
  if (process.env.DEPLOY_KEY) {
    const w = new Wallet(process.env.DEPLOY_KEY);
    return { wallet: w, via: "DEPLOY_KEY", address: w.address };
  }
  let phrase = process.env.DEPLOY_MNEMONIC;
  if (!phrase) {
    phrase = await hiddenPrompt("deploy mnemonic (hidden): ");
  }
  const m = Mnemonic.fromPhrase(phrase.trim()); // throws on bad checksum
  const w = HDNodeWallet.fromMnemonic(m, `m/44'/60'/0'/0/${idx}`);
  return { wallet: w, via: `mnemonic (account ${idx})`, address: w.address };
}
