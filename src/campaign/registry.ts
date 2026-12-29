import type { CampaignStageDefinition } from './level';
import type { StageId } from './types';
import { SPATIAL_STAGES } from './spatial/catalog.js';

/** Access is governed by verified completion; old worlds are recovery records, not live scenes. */
export function resolveStage(id: StageId): CampaignStageDefinition | null {
  return SPATIAL_STAGES.find((stage) => stage.id === id) ?? null;
}
