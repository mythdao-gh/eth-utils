/**
 * Funding stage: make sure the launch wallet can pay for the deployment.
 * Order: existing balance → anvil top-up (local chains) → token→native swap
 * through a UniV2-shaped router (spec.swap) → loud failure with options.
 */
import { Contract, Interface, getAddress } from "ethers";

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

  throw new Error(
    `launch wallet ${wallet.address} has ${balance} wei on chain ${net.chainId}; needs ≥ ${minWei}. ` +
      `Fund it, or configure spec.swap { token, router, amount, minOut } to swap held tokens for gas.`,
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

/** The calldata for the swap stage (exported for unit tests). */
export function swapCalldata({ router, token, weth, amountIn, minOut, to, deadline }) {
  const iface = new Interface([
    "function swapExactTokensForETH(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline) returns (uint256[])",
  ]);
  return iface.encodeFunctionData("swapExactTokensForETH", [amountIn, minOut, [token, weth], to, deadline]);
}
