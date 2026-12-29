import type { StageRun } from "../campaign/run";
import type { InstructionProgram } from "../campaign/types";
import { parseProgram } from "../campaign/validation";
import { postInterpretJson } from "../services/interpret-api";

export type InterpretLine = (text: string, run: StageRun, signal: AbortSignal) => Promise<InstructionProgram>;

export function campaignInterpreter(endpoint: string, unreadableMessage: string): InterpretLine {
  return async (text, run, signal) => {
    const { stageId, id: runId, revision, world } = run;
    const value = await postInterpretJson(endpoint, { text, stageId, runId, revision, attempt: world.attempt, world }, signal);
    const program = value && typeof value === "object" && "program" in value ? parseProgram(value.program) : null;
    if (!program) throw new Error(unreadableMessage);
    return program;
  };
}
