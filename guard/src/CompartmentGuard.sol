// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice One guard module: a DIVERSE implementation of the guarded
///         functionality (e.g. a smart-account execution path). state:
///         Active (can exec), Disabled (broken; bounty claimable),
///         Repairable (disabled but a repair is registered). bounty is
///         sealed at registration and paid to a verified breaker.
struct GuardModule {
    address impl;          // the module contract (adapter over a diverse system)
    uint8 state;           // 0 = Active, 1 = Disabled, 2 = Repairable
    uint256 bounty;        // sealed bounty (wei), paid on a verified break
    address breaker;       // who claimed the break (payout destination)
}

/// @title CompartmentGuard — the Hydra-model guard: N diverse modules guard
///        one asset; a break of one disables it, unseals its bounty, and
///        locks exec until repair. The asset survives unless ALL modules fail.
contract CompartmentGuard {
    /// @dev G-7: the guard is a core behind a GovernedProxy over the MultiBeacon
    ///      id `guard.CompartmentGuard`; its admin (register/repair) and its
    ///      state live in ERC-7201 namespaced slots, not immutables.
    struct Layout {
        mapping(bytes32 => GuardModule) modules;
        bytes32[] moduleIds;
        /// @notice config gate: a governance authority. address(0) = nobody.
        address authority;
        /// @notice bootstrap admin: may configure only while authority == 0
        address bootstrapAdmin;
        bool execLocked;
    }

    /// @notice ERC-7201 slot: keccak256(abi.encode(uint256(keccak256("mythdao.guard.compartment.v1")) - 1)) & ~0xff
    bytes32 private constant GUARD_SLOT = 0x6bee30313966714dcea2d196dc511398a12747a94519066dd576d021f00ff800;

    function _l() private pure returns (Layout storage l) {
        assembly ("memory-safe") {
            l.slot := GUARD_SLOT
        }
    }

    /// @notice Kept as a public read of the modules mapping (mapping accessors
    ///         must be declared where the mapping is, so expose via a getter).
    function modules(bytes32 id) external view returns (address impl, uint8 state, uint256 bounty, address breaker) {
        GuardModule storage m = _l().modules[id];
        return (m.impl, m.state, m.bounty, m.breaker);
    }

    function moduleIds(uint256 i) external view returns (bytes32) {
        return _l().moduleIds[i];
    }

    /// @notice The config gate (a governance authority; 0 while bootstrapping).
    function authority() external view returns (address) {
        return _l().authority;
    }

    /// @notice The bootstrap admin (0 once the gate is handed to an authority).
    function admin() external view returns (address) {
        return _admin();
    }

    function _admin() internal view returns (address) {
        Layout storage l = _l();
        return l.authority == address(0) ? l.bootstrapAdmin : address(0);
    }

    /// @notice One-shot initializer (called atomically by the GovernedProxy ctor).
    function initialize(address admin_) external {
        Layout storage l = _l();
        if (l.bootstrapAdmin != address(0)) revert AlreadyInitialized();
        l.bootstrapAdmin = admin_ == address(0) ? msg.sender : admin_;
    }

    /// @notice Hand the config gate to a governance authority (admin only, once).
    function setAuthority(address next) external {
        Layout storage l = _l();
        if (msg.sender != _admin() || next == address(0)) revert NotAdmin();
        l.authority = next;
    }

    error AlreadyInitialized();
    modifier onlyAdmin() {
        Layout storage l = _l();
        address a = l.authority;
        if (a == address(0)) {
            if (msg.sender != l.bootstrapAdmin) revert NotAdmin();
        } else {
            (bool ok, bytes memory ret) = a.staticcall(
                abi.encodeWithSignature(
                    "isAuthorized(address,address,bytes4,bytes)", address(this), msg.sender, msg.sig, msg.data
                )
            );
            if (!ok || ret.length < 32 || !abi.decode(ret, (bool))) revert NotAdmin();
        }
        _;
    }

    event ModuleRegistered(bytes32 id, address impl, uint256 bounty);
    event ModuleBroken(bytes32 id, address breaker, uint256 bountyPaid);
    event ModuleRepaired(bytes32 id, address newImpl);
    event Executed(bytes32 id, address to, bytes data, uint256 value);

    error NotAdmin();
    error ExecLockedError();
    error ModuleNotActive();
    error BreakNotVerified();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        // the implementation is locked (a bare core cannot be initialized)
        _l().bootstrapAdmin = address(1);
    }

    /// Register a diverse module with a sealed bounty.
    function registerModule(bytes32 id, address impl) external payable onlyAdmin {
        Layout storage l = _l();
        l.modules[id] = GuardModule({ impl: impl, state: 0, bounty: msg.value, breaker: address(0) });
        l.moduleIds.push(id);
        emit ModuleRegistered(id, impl, msg.value);
    }

    /// Execute through an ACTIVE module. Locked (any break) until repair.
    function exec(bytes32 id, address to, bytes calldata data, uint256 value) external {
        Layout storage l = _l();
        if (l.execLocked) revert ExecLockedError();
        GuardModule storage m = l.modules[id];
        if (m.state != 0) revert ModuleNotActive();
        (bool ok,) = m.impl.call(abi.encodeWithSignature("execute(address,bytes,uint256)", to, data, value));
        require(ok, "module exec failed");
        emit Executed(id, to, data, value);
    }

    /// Claim a break: demonstrate the module deviates (v1: an on-chain
    /// challenge the broken impl fails). Disables it, unseals the bounty,
    /// locks exec (repair stays open).
    function claimBreak(bytes32 id, bytes calldata evidence) external {
        Layout storage l = _l();
        GuardModule storage m = l.modules[id];
        require(m.state == 0, "not active");
        // v1 verification: the module's self-check must FAIL given the evidence.
        (bool ok, bytes memory res) =
            m.impl.call(abi.encodeWithSignature("challenge(bytes)", evidence));
        bool healthy = ok && res.length >= 32 && abi.decode(res, (bool));
        if (healthy) revert BreakNotVerified();
        m.state = 1; m.breaker = msg.sender; l.execLocked = true;
        uint256 bounty = m.bounty; m.bounty = 0;
        if (bounty > 0) payable(msg.sender).transfer(bounty);
        emit ModuleBroken(id, msg.sender, bounty);
    }

    /// Repair from the locked state: register a fixed impl, re-enable.
    function repair(bytes32 id, address newImpl) external onlyAdmin {
        Layout storage l = _l();
        GuardModule storage m = l.modules[id];
        require(m.state != 0, "not broken");
        m.impl = newImpl; m.state = 0; m.breaker = address(0);
        l.execLocked = _anyBroken() ? l.execLocked : false;  // unlock only if nothing else broken
        emit ModuleRepaired(id, newImpl);
    }

    function _anyBroken() internal view returns (bool) {
        Layout storage l = _l();
        for (uint256 i; i < l.moduleIds.length; i++) if (l.modules[l.moduleIds[i]].state != 0) return true;
        return false;
    }
    function moduleCount() external view returns (uint256) { return _l().moduleIds.length; }
    function execLocked() external view returns (bool) { return _l().execLocked; }
    receive() external payable {}
}
