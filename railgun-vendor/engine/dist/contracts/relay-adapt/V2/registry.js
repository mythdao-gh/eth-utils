"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RegistryContract = exports.REGISTRY_NAME_RELAY_ADAPT_7702 = void 0;
const ethers_1 = require("ethers");
const abi_1 = require("../../../abi/abi");
exports.REGISTRY_NAME_RELAY_ADAPT_7702 = 'RelayAdapt7702';
class RegistryContract {
    contract;
    address;
    /**
     * Connect to Registry
     * @param deployerAddress - address of Registry
     * @param provider - Network provider
     */
    constructor(deployerAddress, provider) {
        this.address = deployerAddress;
        this.contract = new ethers_1.Contract(deployerAddress, abi_1.ABIRegistry, provider);
    }
    async getContractAddress(contractName) {
        return this.contract.getContractAddress(contractName);
    }
}
exports.RegistryContract = RegistryContract;
//# sourceMappingURL=registry.js.map