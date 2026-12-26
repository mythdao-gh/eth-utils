"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.quickSyncEventsRainderV2 = void 0;
const shared_models_1 = require("@railgun-community/shared-models");
const graph_util_1 = require("../../util/graph-util");
const graph_type_formatters_v2_1 = require("./graph-type-formatters-v2");
const quick_sync_events_graph_v2_1 = require("./quick-sync-events-graph-v2");
// BASE has no Subsquid source. Its history comes from the RAILGUN indexer
// (rainder), which serves blocks -> transactions -> actions instead of flat
// entity lists, so it is projected here into the Subsquid V2 shapes and run
// through the existing V2 formatters. BASE is Action-era from deployment, so
// only Shield, Transact and Unshield actions occur.
const BASE_INDEXER_ENDPOINT = 'https://base-indexer.railgun.org/graphql';
const BLOCK_PAGE_SIZE = 5000;
const TOKEN_FIELDS = 'token { tokenAddress tokenSubID tokenType }';
const BLOCKS_QUERY = `
  query Blocks($first: Int!, $after: String, $from: String!) {
    evmBlocksConnection(
      orderBy: number_ASC
      first: $first
      after: $after
      where: { number_gte: $from }
    ) {
      edges {
        node {
          number
          timestamp
          transactions {
            hash
            actions {
              __typename
              ... on RailgunShield {
                batchStartTreePosition
                commitment {
                  ... on RailgunShieldCommitment {
                    hash treeNumber treePosition fee encryptedBundle shieldKey
                    preimage { npk value ${TOKEN_FIELDS} }
                  }
                }
              }
              ... on RailgunTransaction {
                utxoBatchStartPositionOut
                utxoTreeIn
                nullifiers
                commitments {
                  ... on RailgunTransactCommitment {
                    hash treeNumber treePosition annotationData memo
                    blindedReceiverViewingKey blindedSenderViewingKey
                    ciphertext { data iv tag }
                  }
                }
              }
              ... on RailgunUnshield {
                amount eventLogIndex fee to ${TOKEN_FIELDS}
              }
            }
          }
        }
      }
      pageInfo { endCursor hasNextPage }
    }
  }
`;
const queryBlocksPage = async (startingBlock, after) => {
    const response = await fetch(BASE_INDEXER_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            query: BLOCKS_QUERY,
            variables: {
                first: BLOCK_PAGE_SIZE,
                after,
                from: startingBlock.toString(),
            },
        }),
    });
    if (!response.ok) {
        throw new Error(`BASE indexer returned HTTP ${response.status}`);
    }
    const payload = (await response.json());
    if ((payload.errors?.length ?? 0) > 0 || !payload.data) {
        throw new Error(`BASE indexer returned errors: ${JSON.stringify(payload.errors)}`);
    }
    return payload.data.evmBlocksConnection;
};
const queryBlocks = async (startingBlock) => {
    const blocks = [];
    let after;
    for (;;) {
        // eslint-disable-next-line no-await-in-loop
        const { edges, pageInfo } = await (0, shared_models_1.promiseTimeout)(queryBlocksPage(startingBlock, after), 20000, new Error('Timeout querying BASE indexer for QuickSync of RAILGUN Events'));
        blocks.push(...edges.map(edge => edge.node));
        if (!pageInfo.hasNextPage) {
            return blocks;
        }
        if (pageInfo.endCursor === after) {
            throw new Error('BASE indexer pagination cursor did not advance');
        }
        after = pageInfo.endCursor;
    }
};
const decimal = (value) => BigInt(value).toString();
const token = ({ tokenAddress, tokenSubID, tokenType }) => ({
    tokenAddress,
    tokenType,
    tokenSubID: decimal(tokenSubID),
});
// Subsquid entity ids only feed removeDuplicatesByID; nested entity ids are
// never read by the formatters, hence the casts.
const projectBlocks = (blocks) => {
    const commitments = [];
    const nullifiers = [];
    const unshields = [];
    for (const block of blocks) {
        const blockNumber = block.number;
        const blockTimestamp = (BigInt(block.timestamp) / 1000n).toString();
        for (const { hash: transactionHash, actions } of block.transactions) {
            const event = { blockNumber, blockTimestamp, transactionHash };
            const position = (commitment, batchStart) => ({
                ...event,
                id: `${commitment.treeNumber}-${commitment.treePosition}`,
                treeNumber: Number(commitment.treeNumber),
                treePosition: Number(commitment.treePosition),
                batchStartTreePosition: Number(batchStart),
                hash: decimal(commitment.hash),
            });
            for (const action of actions.flat()) {
                // eslint-disable-next-line no-underscore-dangle
                switch (action.__typename) {
                    case 'RailgunShield': {
                        const { commitment } = action;
                        commitments.push({
                            ...position(commitment, action.batchStartTreePosition),
                            commitmentType: 'ShieldCommitment',
                            preimage: {
                                npk: commitment.preimage.npk,
                                value: commitment.preimage.value,
                                token: token(commitment.preimage.token),
                            },
                            encryptedBundle: commitment.encryptedBundle,
                            shieldKey: commitment.shieldKey,
                            fee: commitment.fee ?? undefined,
                        });
                        break;
                    }
                    case 'RailgunTransaction':
                        action.nullifiers.forEach(nullifier => {
                            nullifiers.push({
                                ...event,
                                id: `${transactionHash}-${nullifiers.length}`,
                                treeNumber: Number(action.utxoTreeIn),
                                nullifier,
                            });
                        });
                        action.commitments.forEach(commitment => {
                            commitments.push({
                                ...position(commitment, action.utxoBatchStartPositionOut),
                                commitmentType: 'TransactCommitment',
                                ciphertext: {
                                    ciphertext: commitment.ciphertext,
                                    blindedSenderViewingKey: commitment.blindedSenderViewingKey,
                                    blindedReceiverViewingKey: commitment.blindedReceiverViewingKey,
                                    annotationData: commitment.annotationData,
                                    // V2 ciphertexts carry one bytes memo, served as a list.
                                    memo: commitment.memo[0],
                                },
                            });
                        });
                        break;
                    case 'RailgunUnshield':
                        unshields.push({
                            ...event,
                            id: `${transactionHash}-${action.eventLogIndex}`,
                            to: action.to,
                            token: token(action.token),
                            amount: action.amount,
                            fee: action.fee,
                            eventLogIndex: action.eventLogIndex.toString(),
                        });
                        break;
                }
            }
        }
    }
    return { commitments, nullifiers, unshields };
};
const quickSyncEventsRainderV2 = async (startingBlock) => {
    const { commitments, nullifiers, unshields } = projectBlocks(await queryBlocks(startingBlock));
    const graphCommitmentBatches = (0, quick_sync_events_graph_v2_1.createGraphCommitmentBatches)((0, graph_util_1.removeDuplicatesByID)(commitments));
    graphCommitmentBatches.sort(quick_sync_events_graph_v2_1.sortByTreeNumberAndStartPosition);
    return {
        nullifierEvents: (0, graph_type_formatters_v2_1.formatGraphNullifierEventsV2)((0, graph_util_1.removeDuplicatesByID)(nullifiers)),
        unshieldEvents: (0, graph_type_formatters_v2_1.formatGraphUnshieldEventsV2)((0, graph_util_1.removeDuplicatesByID)(unshields)),
        commitmentEvents: (0, graph_type_formatters_v2_1.formatGraphCommitmentEventsV2)(graphCommitmentBatches),
    };
};
exports.quickSyncEventsRainderV2 = quickSyncEventsRainderV2;
//# sourceMappingURL=quick-sync-events-rainder-v2.js.map