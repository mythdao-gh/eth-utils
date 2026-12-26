import { NetworkName } from '@railgun-community/shared-models';
import { RelayAdapt7702, RelayAdapt7702ExecutionDetails, RelayAdapt7702ExecutionType, TransactionStructV2 } from '@railgun-community/engine';
import { Provider } from 'ethers';
export declare const getRelayAdapt7702ExecutionTypeForNetwork: (networkName: NetworkName) => RelayAdapt7702ExecutionType;
export declare const getRelayAdapt7702ExecuteNonce: (provider: Provider, ephemeralAddress: string, executionType: RelayAdapt7702ExecutionType) => Promise<Optional<bigint>>;
export declare const getRelayAdapt7702ExecutionDetails: (provider: Provider, networkName: NetworkName, ephemeralAddress: string) => Promise<RelayAdapt7702ExecutionDetails>;
export declare const encodeRelayAdapt7702Execute: (transactions: TransactionStructV2[], actionData: RelayAdapt7702.ActionDataStruct, signature: string, executionDetails: RelayAdapt7702ExecutionDetails) => string;
