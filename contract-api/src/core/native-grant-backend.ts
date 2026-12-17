import { Interface, getAddress, isHexString, keccak256, type Log, type Provider } from "ethers";
import type { Address, Hex } from "./types.js";
import type { GrantedNativeTransfer, NativeGrantBackend, NativeTransferGrant } from "./delegation.js";

const ABI = new Interface([
  "function grantNativeTransfer(address session,address recipient,uint256 cap,uint48 expiry) returns(bytes32)",
  "function revokeNativeTransfer(bytes32 id)",
  "function nativeTransferEpoch() view returns(uint256)",
  "function nativeTransferGrant(bytes32 id) view returns((address session,uint48 expiry,address recipient,uint256 chainId,uint256 remaining,uint256 epoch) grant,bool active)",
  "event NativeTransferGranted(bytes32 indexed id,address indexed session,address indexed recipient,uint256 cap,uint48 expiry)",
  "event NativeTransferRevoked(bytes32 indexed id)",
]);

export interface NativeManagerOptions {
  account: Address;
  chainId: Hex;
  manager: Address;
  /** Review and pin this deployment, including implementation, account binding, and module enablement if applicable. */
  verifyDeployment(): Promise<boolean>;
  /** Existing owner-authorized wallet execution. Return the confirmed chain tx hash. */
  executeAsAccount(call: { to: Address; data: Hex; value: 0n }): Promise<Hex>;
  provider: Pick<Provider, "getNetwork" | "getBlock" | "call" | "waitForTransaction">;
}

/** Adapter for the shared Sphinc and Safe native-transfer manager ABI. */
export function nativeManagerBackend(opts: NativeManagerOptions): NativeGrantBackend {
  const { provider } = opts;
  const account = getAddress(opts.account) as Address;
  const manager = getAddress(opts.manager) as Address;
  const chainId = `0x${BigInt(opts.chainId).toString(16)}` as Hex;
  const available = async () => (await provider.getNetwork()).chainId === BigInt(chainId) && await opts.verifyDeployment();
  async function logs(method: string, args: unknown[]): Promise<Log[]> {
    if (!await available()) throw new Error("native delegation deployment is not verified");
    const hash = await opts.executeAsAccount({ to: manager, data: ABI.encodeFunctionData(method, args) as Hex, value: 0n });
    const receipt = await provider.waitForTransaction(hash);
    if (receipt?.status !== 1) throw new Error("delegation transaction did not succeed");
    return receipt.logs.filter((log) => getAddress(log.address) === manager);
  }
  async function read(method: string, args: unknown[] = []) {
    return ABI.decodeFunctionResult(method, await provider.call({ to: manager, data: ABI.encodeFunctionData(method, args) }));
  }
  function assertScope(grant: GrantedNativeTransfer) {
    if (getAddress(grant.from) !== account || getAddress(grant.delegationManager) !== manager ||
        BigInt(grant.chainId) !== BigInt(chainId) || !isHexString(grant.context, 32)) throw new Error("grant scope mismatch");
  }
  return {
    account, chainId, available,
    async now() {
      const block = await provider.getBlock("latest");
      if (!block) throw new Error("no chain timestamp");
      return block.timestamp;
    },
    async issue(grant: Readonly<NativeTransferGrant>) {
      if (getAddress(grant.from) !== account || BigInt(grant.chainId) !== BigInt(chainId)) throw new Error("grant scope mismatch");
      const { recipient, allowance } = grant.permission.data;
      const expiry = grant.rules[0].data.timestamp;
      const events = (await logs("grantNativeTransfer", [grant.to, recipient, allowance, expiry])).map((log) => ABI.parseLog(log));
      const issued = events.filter((event) => event?.name === "NativeTransferGranted" &&
        event.args.session === getAddress(grant.to) && event.args.recipient === getAddress(recipient) &&
        event.args.cap === BigInt(allowance) && event.args.expiry === BigInt(expiry));
      if (issued.length !== 1 || !issued[0]) throw new Error("confirmed transaction did not register the approved grant");
      return { context: issued[0].args.id as Hex, delegationManager: manager };
    },
    async revoke(grant) {
      assertScope(grant);
      const events = (await logs("revokeNativeTransfer", [grant.context])).map((log) => ABI.parseLog(log));
      if (!events.some((event) => event?.name === "NativeTransferRevoked" && event.args.id === grant.context)) {
        throw new Error("confirmed transaction did not revoke the grant");
      }
    },
    async notRevoked(grant) {
      assertScope(grant);
      if ((await provider.getNetwork()).chainId !== BigInt(chainId)) return false;
      const [onchain] = await read("nativeTransferGrant", [grant.context]);
      const [epoch] = await read("nativeTransferEpoch");
      return onchain.session === getAddress(grant.to) && onchain.chainId === BigInt(chainId) && onchain.epoch === epoch;
    },
  };
}
