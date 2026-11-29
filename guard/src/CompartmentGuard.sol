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
    mapping(bytes32 => GuardModule) public modules;
    bytes32[] public moduleIds;
    address public immutable admin;          // registers modules / repairs
    bool public execLocked;                  // true once any module breaks

    event ModuleRegistered(bytes32 id, address impl, uint256 bounty);
    event ModuleBroken(bytes32 id, address breaker, uint256 bountyPaid);
    event ModuleRepaired(bytes32 id, address newImpl);
    event Executed(bytes32 id, address to, bytes data, uint256 value);

    error NotAdmin();
    error ExecLockedError();
    error ModuleNotActive();
    error BreakNotVerified();

    constructor() { admin = msg.sender; }
    modifier onlyAdmin() { if (msg.sender != admin) revert NotAdmin(); _; }

    /// Register a diverse module with a sealed bounty.
    function registerModule(bytes32 id, address impl) external payable onlyAdmin {
        modules[id] = GuardModule({ impl: impl, state: 0, bounty: msg.value, breaker: address(0) });
        moduleIds.push(id);
        emit ModuleRegistered(id, impl, msg.value);
    }

    /// Execute through an ACTIVE module. Locked (any break) until repair.
    function exec(bytes32 id, address to, bytes calldata data, uint256 value) external {
        if (execLocked) revert ExecLockedError();
        GuardModule storage m = modules[id];
        if (m.state != 0) revert ModuleNotActive();
        (bool ok,) = m.impl.call(abi.encodeWithSignature("execute(address,bytes,uint256)", to, data, value));
        require(ok, "module exec failed");
        emit Executed(id, to, data, value);
    }

    /// Claim a break: demonstrate the module deviates (v1: an on-chain
    /// challenge the broken impl fails). Disables it, unseals the bounty,
    /// locks exec (repair stays open).
    function claimBreak(bytes32 id, bytes calldata evidence) external {
        GuardModule storage m = modules[id];
        require(m.state == 0, "not active");
        // v1 verification: the module's self-check must FAIL given the evidence.
        (bool ok, bytes memory res) =
            m.impl.call(abi.encodeWithSignature("challenge(bytes)", evidence));
        bool healthy = ok && res.length >= 32 && abi.decode(res, (bool));
        if (healthy) revert BreakNotVerified();
        m.state = 1; m.breaker = msg.sender; execLocked = true;
        uint256 bounty = m.bounty; m.bounty = 0;
        if (bounty > 0) payable(msg.sender).transfer(bounty);
        emit ModuleBroken(id, msg.sender, bounty);
    }

    /// Repair from the locked state: register a fixed impl, re-enable.
    function repair(bytes32 id, address newImpl) external onlyAdmin {
        GuardModule storage m = modules[id];
        require(m.state != 0, "not broken");
        m.impl = newImpl; m.state = 0; m.breaker = address(0);
        execLocked = _anyBroken() ? execLocked : false;  // unlock only if nothing else broken
        emit ModuleRepaired(id, newImpl);
    }

    function _anyBroken() internal view returns (bool) {
        for (uint256 i; i < moduleIds.length; i++) if (modules[moduleIds[i]].state != 0) return true;
        return false;
    }
    function moduleCount() external view returns (uint256) { return moduleIds.length; }
    receive() external payable {}
}
