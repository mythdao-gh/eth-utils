// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AuthVote} from "./AuthVote.sol";
import {IGovernanceOwner} from "./IGovernanceOwner.sol";

/// @title Committee — a weighted signer set that signs and sends transactions
/// @notice Members carry weights in basis points (summing to 10_000) and a
///         threshold. To send a batch, members sign the EIP-712 `CommitteeTx`
///         envelope (`committee`, `chainId`, `nonce`, `callsHash`); a relayer
///         submits the signatures and the calls. The calls run iff the summed
///         weight of valid signers reaches `thresholdBps`, and the nonce
///         prevents replay.
///
///         Signatures are verified scheme-uniformly (`AuthVote.isValidSignature`
///         — EOA or ERC-1271), so a member may be an EOA, a smart account, a
///         WOTS+C account or a floret account.
///
///         The roster and weights are managed by `elector` — a futarchy
///         `GovernanceExecutor` (a passed decision's batch calls `setRoster`),
///         never a bare key after bootstrap.
contract Committee is IGovernanceOwner {
    struct Member {
        address who;
        uint16 weightBps;
    }

    struct Signed {
        address signer;
        bytes sig;
    }

    // ERC-7201-ish namespaced slot (a committee may be a proxy target later).
    bytes32 private constant SLOT = 0x9f2c1b7a6e5d4c3b2a1908f7e6d5c4b3a2918070605f4e3d2c1b0a99887766f0;

    struct Layout {
        Member[] members;
        uint16 thresholdBps;
        address elector;
        uint256 nonce;
        uint256 totalWeightBps;
    }

    event RosterSet(address indexed elector, uint16 thresholdBps, uint256 count);
    event Executed(uint256 indexed nonce, address caller);
    event ElectorSet(address indexed previous, address indexed next);

    error NotElector();
    error BadRoster(uint256 total);
    error BadThreshold(uint16 threshold);
    error NotEnoughWeight(uint256 have, uint16 need);
    error CallFailed(uint256 index, bytes reason);
    error LengthMismatch();
    error DuplicateSigner(address signer);
    error ZeroAddress();

    function _l() private pure returns (Layout storage l) {
        assembly ("memory-safe") {
            l.slot := SLOT
        }
    }

    constructor(address elector_, Member[] memory members_, uint16 thresholdBps_) {
        if (elector_ == address(0)) revert ZeroAddress();
        Layout storage l = _l();
        l.elector = elector_;
        _setRoster(l, members_, thresholdBps_);
    }

    modifier onlyElector() {
        if (msg.sender != _l().elector) revert NotElector();
        _;
    }

    // ---- reads -------------------------------------------------------------

    function elector() external view returns (address) {
        return _l().elector;
    }

    function nonce() external view returns (uint256) {
        return _l().nonce;
    }

    function thresholdBps() external view returns (uint16) {
        return _l().thresholdBps;
    }

    function members() external view returns (Member[] memory) {
        return _l().members;
    }

    function totalWeightBps() external view returns (uint256) {
        return _l().totalWeightBps;
    }

    function memberWeight(address who) public view returns (uint16) {
        Member[] storage ms = _l().members;
        for (uint256 i = 0; i < ms.length; i++) {
            if (ms[i].who == who) return ms[i].weightBps;
        }
        return 0;
    }

    // ---- roster (the futarchy elects) --------------------------------------

    /// @notice Elect / replace the roster and weights. Only the elector (the
    ///         futarchy executor after a passed decision, or a bootstrap
    ///         address before the first handover).
    function setRoster(Member[] calldata members_, uint16 thresholdBps_) external onlyElector {
        _setRoster(_l(), members_, thresholdBps_);
    }

    /// @notice Hand the elector role over (bootstrap -> GovernanceExecutor).
    function setElector(address next) external onlyElector {
        if (next == address(0)) revert ZeroAddress();
        emit ElectorSet(_l().elector, next);
        _l().elector = next;
    }

    function _setRoster(Layout storage l, Member[] memory members_, uint16 thresholdBps_) internal {
        if (thresholdBps_ < 5000 || thresholdBps_ > 10_000) revert BadThreshold(thresholdBps_);
        delete l.members;
        uint256 total;
        for (uint256 i = 0; i < members_.length; i++) {
            if (members_[i].who == address(0)) revert ZeroAddress();
            l.members.push(members_[i]);
            total += members_[i].weightBps;
        }
        if (total != 10_000) revert BadRoster(total);
        l.totalWeightBps = total;
        l.thresholdBps = thresholdBps_;
        emit RosterSet(msg.sender, thresholdBps_, members_.length);
    }

    // ---- signed execution --------------------------------------------------

    /// @notice Execute a batch authorized by committee signatures.
    /// @param targets the calls' targets
    /// @param values the calls' values
    /// @param datas the calls' calldata
    /// @param sigs one (signer, sig) pair per signing member; the signer must be
    ///        in the roster and appear once. Weight is summed; the batch runs iff
    ///        it reaches `thresholdBps`.
    function execute(
        address[] calldata targets,
        uint256[] calldata values,
        bytes[] calldata datas,
        Signed[] calldata sigs
    ) external returns (bytes[] memory results) {
        if (targets.length != values.length || targets.length != datas.length) revert LengthMismatch();
        Layout storage l = _l();
        bytes32 callsHash = keccak256(abi.encode(targets, values, datas));
        bytes32 structHash = AuthVote.committeeTxStructHash(address(this), block.chainid, l.nonce, callsHash);
        bytes32 d = AuthVote.digest(
            AuthVote.domainSeparator("mythdao.committee", "1", block.chainid, address(this)), structHash
        );

        uint256 weight;
        address[] memory seen = new address[](sigs.length);
        for (uint256 i = 0; i < sigs.length; i++) {
            address signer = sigs[i].signer;
            for (uint256 j = 0; j < i; j++) {
                if (seen[j] == signer) revert DuplicateSigner(signer);
            }
            seen[i] = signer;
            uint16 w = memberWeight(signer);
            if (w == 0) continue;
            if (!AuthVote.isValidSignature(signer, d, sigs[i].sig)) continue;
            weight += w;
        }
        if (weight < l.thresholdBps) revert NotEnoughWeight(weight, l.thresholdBps);

        uint256 n = l.nonce;
        l.nonce = n + 1;
        results = new bytes[](targets.length);
        for (uint256 i = 0; i < targets.length; i++) {
            (bool ok, bytes memory ret) = targets[i].call{value: values[i]}(datas[i]);
            if (!ok) revert CallFailed(i, ret);
            results[i] = ret;
        }
        emit Executed(n, msg.sender);
    }

    /// @notice `IGovernanceOwner`: one call on behalf of the committee. Only the
    ///         elector may use this unsigned path — it is the futarchy
    ///         executor's already-authorized call, not a public entry.
    function execute(address to, uint256 value, bytes calldata data) external returns (bytes memory ret) {
        if (msg.sender != _l().elector) revert NotElector();
        bool ok;
        (ok, ret) = to.call{value: value}(data);
        if (!ok) revert CallFailed(0, ret);
    }
}
