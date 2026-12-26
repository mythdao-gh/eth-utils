"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const chai_1 = __importDefault(require("chai"));
const shared_models_1 = require("@railgun-community/shared-models");
const artifact_util_1 = require("../artifact-util");
const { expect } = chai_1.default;
const POI_CID = 'QmZ2MyM6TKxffkv6stuo2hFwmUfs3q4xgMYN164Sje8new';
describe('artifact-util', () => {
    it('Should map POI artifacts onto the V2 tree layout', () => {
        const variant3x3 = (0, artifact_util_1.getArtifactVariantStringPOI)(3, 3);
        const variant13x13 = (0, artifact_util_1.getArtifactVariantStringPOI)(13, 13);
        const base = `https://ipfs-lb.com/ipfs/${POI_CID}`;
        expect((0, artifact_util_1.getArtifactUrl)(shared_models_1.ArtifactName.ZKEY, variant3x3)).to.equal(`${base}/circuits/03x03/zkey.br`);
        expect((0, artifact_util_1.getArtifactUrl)(shared_models_1.ArtifactName.VKEY, variant3x3)).to.equal(`${base}/circuits/03x03/vkey.json`);
        expect((0, artifact_util_1.getArtifactUrl)(shared_models_1.ArtifactName.WASM, variant3x3)).to.equal(`${base}/prover/snarkjs/03x03.wasm.br`);
        expect((0, artifact_util_1.getArtifactUrl)(shared_models_1.ArtifactName.DAT, variant3x3)).to.equal(`${base}/prover/native-legacy/03x03.dat.br`);
        expect((0, artifact_util_1.getArtifactUrl)(shared_models_1.ArtifactName.ZKEY, variant13x13)).to.equal(`${base}/circuits/13x13/zkey.br`);
        expect((0, artifact_util_1.getArtifactUrl)(shared_models_1.ArtifactName.DAT, variant13x13)).to.equal(`${base}/prover/native-legacy/13x13.dat.br`);
    });
    it('Should reject POI variants outside the published circuits', () => {
        expect(() => (0, artifact_util_1.getArtifactUrl)(shared_models_1.ArtifactName.ZKEY, (0, artifact_util_1.getArtifactVariantStringPOI)(13, 12))).to.throw('Invalid POI artifact: POI_13x12.');
    });
    it('Should key the POI download directory by CID', () => {
        expect((0, artifact_util_1.artifactDownloadsDir)((0, artifact_util_1.getArtifactVariantStringPOI)(3, 3))).to.equal(`artifacts-v2.1/${POI_CID}/POI_3x3`);
    });
    it('Should leave the master artifact paths alone', () => {
        expect((0, artifact_util_1.getArtifactUrl)(shared_models_1.ArtifactName.ZKEY, '02x02')).to.equal('https://ipfs-lb.com/ipfs/QmUsmnK4PFc7zDp2cmC4wBZxYLjNyRgWfs5GNcJJ2uLcpU/circuits/02x02/zkey.br');
        expect((0, artifact_util_1.artifactDownloadsDir)('02x02')).to.equal('artifacts-v2.1/02x02');
    });
});
//# sourceMappingURL=artifact-util.test.js.map