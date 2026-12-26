"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getArtifactUrl = exports.decompressArtifact = exports.getArtifactDownloadsPaths = exports.artifactDownloadsPath = exports.getArtifactVariantStringPOI = exports.getArtifactVariantString = exports.artifactDownloadsDir = exports.ARTIFACT_VARIANT_STRING_POI_PREFIX = void 0;
const shared_models_1 = require("@railgun-community/shared-models");
const decompress_1 = __importDefault(require("brotli/decompress"));
const IPFS_GATEWAY = 'https://ipfs-lb.com';
const MASTER_IPFS_HASH_ARTIFACTS = 'QmUsmnK4PFc7zDp2cmC4wBZxYLjNyRgWfs5GNcJJ2uLcpU';
const IPFS_HASH_ARTIFACTS_POI = 'QmZ2MyM6TKxffkv6stuo2hFwmUfs3q4xgMYN164Sje8new';
exports.ARTIFACT_VARIANT_STRING_POI_PREFIX = 'POI';
const artifactDownloadsDir = (artifactVariantString) => {
    if (artifactVariantString.startsWith(exports.ARTIFACT_VARIANT_STRING_POI_PREFIX)) {
        return `artifacts-v2.1/${IPFS_HASH_ARTIFACTS_POI}/${artifactVariantString}`;
    }
    return `artifacts-v2.1/${artifactVariantString}`;
};
exports.artifactDownloadsDir = artifactDownloadsDir;
const getArtifactVariantString = (nullifiers, commitments) => {
    return `${nullifiers.toString().padStart(2, '0')}x${commitments.toString().padStart(2, '0')}`;
};
exports.getArtifactVariantString = getArtifactVariantString;
const getArtifactVariantStringPOI = (maxInputs, maxOutputs) => {
    return `${exports.ARTIFACT_VARIANT_STRING_POI_PREFIX}_${maxInputs}x${maxOutputs}`;
};
exports.getArtifactVariantStringPOI = getArtifactVariantStringPOI;
const POI_CIRCUIT_DIRS = {
    [(0, exports.getArtifactVariantStringPOI)(3, 3)]: (0, exports.getArtifactVariantString)(3, 3),
    [(0, exports.getArtifactVariantStringPOI)(13, 13)]: (0, exports.getArtifactVariantString)(13, 13),
};
const artifactDownloadsPath = (artifactName, artifactVariantString) => {
    switch (artifactName) {
        case shared_models_1.ArtifactName.WASM:
            return `${(0, exports.artifactDownloadsDir)(artifactVariantString)}/wasm`;
        case shared_models_1.ArtifactName.ZKEY:
            return `${(0, exports.artifactDownloadsDir)(artifactVariantString)}/zkey`;
        case shared_models_1.ArtifactName.VKEY:
            return `${(0, exports.artifactDownloadsDir)(artifactVariantString)}/vkey.json`;
        case shared_models_1.ArtifactName.DAT:
            return `${(0, exports.artifactDownloadsDir)(artifactVariantString)}/dat`;
    }
};
exports.artifactDownloadsPath = artifactDownloadsPath;
const getArtifactDownloadsPaths = (artifactVariantString) => {
    return {
        [shared_models_1.ArtifactName.ZKEY]: (0, exports.artifactDownloadsPath)(shared_models_1.ArtifactName.ZKEY, artifactVariantString),
        [shared_models_1.ArtifactName.WASM]: (0, exports.artifactDownloadsPath)(shared_models_1.ArtifactName.WASM, artifactVariantString),
        [shared_models_1.ArtifactName.VKEY]: (0, exports.artifactDownloadsPath)(shared_models_1.ArtifactName.VKEY, artifactVariantString),
        [shared_models_1.ArtifactName.DAT]: (0, exports.artifactDownloadsPath)(shared_models_1.ArtifactName.DAT, artifactVariantString),
    };
};
exports.getArtifactDownloadsPaths = getArtifactDownloadsPaths;
const decompressArtifact = (arrayBuffer) => {
    const decompress = decompress_1.default;
    return decompress(Buffer.from(arrayBuffer));
};
exports.decompressArtifact = decompressArtifact;
const getArtifactIPFSFilepath = (artifactName, artifactVariantString) => {
    switch (artifactName) {
        case shared_models_1.ArtifactName.ZKEY:
            return `circuits/${artifactVariantString}/zkey.br`;
        case shared_models_1.ArtifactName.WASM:
            return `prover/snarkjs/${artifactVariantString}.wasm.br`;
        case shared_models_1.ArtifactName.VKEY:
            return `circuits/${artifactVariantString}/vkey.json`;
        case shared_models_1.ArtifactName.DAT:
            return `prover/native/${artifactVariantString}.dat.br`;
    }
    throw new Error('Invalid artifact.');
};
const getArtifactIPFSFilepathPOI = (artifactName, circuitDir) => {
    switch (artifactName) {
        case shared_models_1.ArtifactName.ZKEY:
            return `circuits/${circuitDir}/zkey.br`;
        case shared_models_1.ArtifactName.VKEY:
            return `circuits/${circuitDir}/vkey.json`;
        case shared_models_1.ArtifactName.WASM:
            return `prover/snarkjs/${circuitDir}.wasm.br`;
        case shared_models_1.ArtifactName.DAT:
            return `prover/native-legacy/${circuitDir}.dat.br`;
    }
    throw new Error('Invalid artifact.');
};
const getArtifactUrl = (artifactName, artifactVariantString) => {
    if (artifactVariantString.startsWith(exports.ARTIFACT_VARIANT_STRING_POI_PREFIX)) {
        const circuitDir = POI_CIRCUIT_DIRS[artifactVariantString];
        if (!(0, shared_models_1.isDefined)(circuitDir)) {
            throw new Error(`Invalid POI artifact: ${artifactVariantString}.`);
        }
        return `${IPFS_GATEWAY}/ipfs/${IPFS_HASH_ARTIFACTS_POI}/${getArtifactIPFSFilepathPOI(artifactName, circuitDir)}`;
    }
    const artifactFilepath = getArtifactIPFSFilepath(artifactName, artifactVariantString);
    return `${IPFS_GATEWAY}/ipfs/${MASTER_IPFS_HASH_ARTIFACTS}/${artifactFilepath}`;
};
exports.getArtifactUrl = getArtifactUrl;
//# sourceMappingURL=artifact-util.js.map