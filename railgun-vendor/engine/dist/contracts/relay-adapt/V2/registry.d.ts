import { Provider } from 'ethers';
export declare const REGISTRY_NAME_RELAY_ADAPT_7702 = "RelayAdapt7702";
export declare class RegistryContract {
    private readonly contract;
    readonly address: string;
    /**
     * Connect to Registry
     * @param deployerAddress - address of Registry
     * @param provider - Network provider
     */
    constructor(deployerAddress: string, provider: Provider);
    getContractAddress(contractName: string): Promise<string>;
}
