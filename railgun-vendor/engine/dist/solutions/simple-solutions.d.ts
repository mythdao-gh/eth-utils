import { TXO, TreeBalance } from '../models';
import { SigningEnvelope } from './nullifiers';
export declare function findExactSolutionsOverTargetValue(treeBalance: TreeBalance, totalRequired: bigint, envelope?: SigningEnvelope): Optional<TXO[]>;
