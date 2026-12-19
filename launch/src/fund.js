/**
 * Funding stage: make sure the launch wallet can pay for the deployment.
 * Order: existing balance → anvil top-up (local chains) → token→native swap
 * through a UniV2-shaped router (spec.swap) → loud failure with options.
 */
import { Contract, Interface, getAddress, Wallet } from "ethers";

const ANVIL_CHAINS = new Set([31337, 1337]);

/**
 * @param provider ethers provider
 * @param wallet connected wallet
 * @param {object} opts { minWei: bigint, swap?: { token, router, amount, minOut } }
 */
export async function ensureGas(provider, wallet, opts) {
  const minWei = opts.minWei ?? 50_000_000_000_000_000n; // 0.05 ETH default
  const balance = await provider.getBalance(wallet.address);
  if (balance >= minWei) return { funded: true, via: "balance", balance };

  const net = await provider.getNetwork();
  const clientVersion = await provider.send("web3_clientVersion", []).catch(() => "");
  if (ANVIL_CHAINS.has(Number(net.chainId)) && /anvil/i.test(clientVersion)) {
    const target = minWei * 20n;
    await provider.send("anvil_setBalance", [wallet.address, "0x" + target.toString(16)]);
    return { funded: true, via: "anvil_setBalance", balance: target };
  }

  if (opts.swap) return swapForGas(provider, wallet, opts.swap, minWei, balance);

  if (opts.funding?.mode === "private") {
    return privateUnshield(provider, wallet, opts.funding, minWei, balance);
  }
  if (opts.funding?.mode === "crosschain") {
    return bridgeForGas(provider, wallet, opts.funding, minWei, balance);
  }

  throw new Error(
    `launch wallet ${wallet.address} has ${balance} wei on chain ${net.chainId}; needs ≥ ${minWei}. ` +
      `Fund it, or configure spec.swap (UniV2) or spec.funding ({ mode: private | crosschain }).`,
  );
}

/** Swap a held ERC-20 for native gas via a UniV2-shaped router. */
async function swapForGas(provider, wallet, swap, minWei, balance) {
  const router = new Contract(
    swap.router,
    [
      "function WETH() view returns (address)",
      "function swapExactTokensForETH(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline) returns (uint256[])",
    ],
    wallet,
  );
  const token = new Contract(swap.token, ["function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"], wallet);
  const held = await token.balanceOf(wallet.address);
  const amountIn = BigInt(swap.amount);
  if (held < amountIn) throw new Error(`swap: wallet holds ${held} of ${swap.token}, need ${amountIn}`);
  const weth = await router.WETH();
  const needed = minWei - balance;
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
  const approveTx = await token.approve(swap.router, amountIn);
  await approveTx.wait();
  const swapTx = await router.swapExactTokensForETH(
    amountIn,
    BigInt(swap.minOut ?? needed),
    [getAddress(swap.token), getAddress(weth)],
    wallet.address,
    deadline,
  );
  await swapTx.wait();
  const after = await provider.getBalance(wallet.address);
  if (after < minWei) throw new Error(`swap landed ${after} wei — still below ${minWei}`);
  return { funded: true, via: "swap", balance: after };
}

/**
 * Private funding: unshield native gas from the operator's RAILGUN balance
 * to the (fresh) launch deployer, so the deployer's funding source is
 * unlinkable to the operator's identity. Builds on the existing
 * railgun/private-deploy.ts machinery (a FundingSource that unshields).
 */
async function privateUnshield(provider, wallet, funding, minWei, balance) {
  const { railgunHost } = funding;
  if (!railgunHost) throw new Error("funding.mode=private needs funding.railgunHost (the operator's shielded host)");
  const { resolveRailgunContext } = await import("@mythdao/contract-api/src/host-railgun.js");
  const ctx = await resolveRailgunContext(railgunHost);
  const needed = minWei - balance;
  const gen = ctx.fund(wallet.address, needed, {});
  let step = await gen.next();
  while (!step.done) step = await gen.next();
  const after = await provider.getBalance(wallet.address);
  if (after < minWei) throw new Error(`private unshield landed ${after} wei — still below ${minWei}`);
  return { funded: true, via: "private-unshield", balance: after };
}

/**
 * Cross-chain funding: bridge native gas from a source chain to the target
 * chain via an intent bridge (the flow's deposit → await(Fill) shape). The
 * launcher builds the GKE1 flow and drives it through contract-api's
 * executeFlow with per-chain hosts.
 */
async function bridgeForGas(provider, wallet, funding, minWei, balance) {
  const { sourceChain, sourceRpc, bridge: bridgeAddr, amount } = funding;
  if (!sourceChain || !sourceRpc || !bridgeAddr || !amount)
    throw new Error("funding.mode=crosschain needs { sourceChain, sourceRpc, bridge, amount }");
  const { JsonRpcProvider } = await import("ethers");
  const sourceProvider = new JsonRpcProvider(sourceRpc);
  const sourceWallet = wallet.connect(sourceProvider);
  // bridge deposit on the source chain (the fill lands on the target chain)
  const { Interface } = await import("ethers");
  const data = new Interface(["function deposit(uint256 amount)"]).encodeFunctionData("deposit", [BigInt(amount)]);
  const tx = await sourceWallet.sendTransaction({ to: bridgeAddr, data });
  await tx.wait();
  // the fill lands asynchronously — poll the target chain for the balance
  for (let i = 0; i < 120; i++) {
    const after = await provider.getBalance(wallet.address);
    if (after >= minWei) return { funded: true, via: "bridge", balance: after, sourceTx: tx.hash };
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error(`bridge fill never landed (source tx ${tx.hash})`);
}

/** The calldata for the swap stage (exported for unit tests). */
export function swapCalldata({ router, token, weth, amountIn, minOut, to, deadline }) {
  const iface = new Interface([
    "function swapExactTokensForETH(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline) returns (uint256[])",
  ]);
  return iface.encodeFunctionData("swapExactTokensForETH", [amountIn, minOut, [token, weth], to, deadline]);
}
