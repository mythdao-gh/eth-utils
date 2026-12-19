import type { PipelineEvent, PipelineResult, PipelineStage } from "./types.js";
/**
 * Runs a sequence of stages, each on its own interaction context, feeding each
 * stage the results of the ones before it. This is how a private deployment
 * composes a RAILGUN funding stage with a direct ephemeral-deployer stage.
 */
export declare function runPipeline(stages: PipelineStage[]): AsyncGenerator<PipelineEvent, PipelineResult>;
