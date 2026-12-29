import { describe, expect, it } from 'vitest';
import { SPATIAL_STAGES } from '../src/campaign/spatial/catalog';
import { SPATIAL_INTENT_CASES, spatialFixtureProgram } from './fixtures/spatial-intents';
import { runSceneProgram } from '../scripts/lib/run-campaign-probe';
import { parseStageRun } from '../src/campaign/run-validation';
import { createCampaignRun, createStageRun, writeStageProgram, departStage, advanceStage, acknowledgePresentation, retryStage, abandonStage, type StageRun } from '../src/campaign/run';
import { stageDynamics } from '../src/campaign/level';
import type { PhysicalAction } from '../src/campaign/types';

/** Reads the run back from storage, as a reload at this step would. */
function reload(run: StageRun): StageRun {
  const stored = parseStageRun(JSON.parse(JSON.stringify(run)));
  expect(stored, `${run.world.segmentId}: a save no reload could read after "${run.statusReason}"`).not.toBeNull();
  return stored!;
}
function settle(run: StageRun, stage: typeof SPATIAL_STAGES[number]): StageRun {
  for(let i=0;i<512 && ['running','waiting'].includes(run.phase);i++) run=advanceStage(acknowledgePresentation(run),stageDynamics(stage));
  return acknowledgePresentation(run);
}
/** Plays one note in one scene, reading every step back from storage. */
function playNote(sceneId: string, actions: PhysicalAction[], isOver = (run: StageRun) => run.phase === 'failed'): StageRun {
  const stage = SPATIAL_STAGES.find((item) => item.segments.some((scene) => scene.id === sceneId))!;
  const scene = stage.segments.find((item) => item.id === sceneId)!;
  let run = writeStageProgram(createStageRun(`note-${sceneId}`, scene.enter(null), stage.contentRevision), {
    version: 2, id: 'note', text: 'note', model: 'fixture', scope: { stageId: stage.id }, guard: false,
    body: actions.length === 1 ? actions[0] : { kind: 'sequence', children: actions },
  });
  run = departStage(run);
  for (let i = 0; i < 40 && !isOver(run); i++) run = reload(advanceStage(acknowledgePresentation(run), stageDynamics(stage)));
  return acknowledgePresentation(run);
}
describe('spatial campaign integration (explicit fixtures, no AI)', () => {
  it('defines 54 real scenes under one spatial lifecycle', () => {
    expect(SPATIAL_STAGES).toHaveLength(9);
    expect(SPATIAL_INTENT_CASES).toHaveLength(54);
    for(const stage of SPATIAL_STAGES) {
      expect(stage.contentRevision).toBe('spatial-v1');
      expect(stage.segments).toHaveLength(6);
      for(const scene of stage.segments) expect(scene.scene?.spatial).toBeDefined();
    }
  });
  for(const stage of SPATIAL_STAGES) {
    it(`chapter ${stage.id} keeps every scene stationary without a written command`,()=>{
      for(const scene of stage.segments) {
        const initial=departStage(createStageRun(`idle-${scene.id}`,scene.enter(null),stage.contentRevision));
        const stopped=advanceStage(initial,stageDynamics(stage));
        expect(stopped.phase,scene.id).toBe('blocked');
        expect(stopped.world,scene.id).toEqual(initial.world);
        expect(stopped.notebook.deaths,scene.id).toBe(0);
        expect(stopped.events.filter(event=>event.actor==='hero'),scene.id).toHaveLength(0);
        expect(stopped.presentation,scene.id).toBeNull();
      }
    });
    for(const scene of stage.segments) {
      it(`${scene.id} intended program traverses the actual spatial engine and serializes`,()=>{
        const intent=SPATIAL_INTENT_CASES.find(c=>c.segmentId===scene.id)!;
        const {run}=runSceneProgram(stage,scene,spatialFixtureProgram(intent));
        expect(run.statusReason, JSON.stringify(run.events.slice(-2))).not.toBeUndefined();
        expect(run.phase,run.statusReason??'unfinished').toBe('cleared');
        const actorActions=run.events.filter(event=>event.actor!==null);
        expect(actorActions.length,scene.id).toBeGreaterThan(0);
        expect(actorActions.every(event=>event.instructionId===`spatial-fixture-${scene.id}`),scene.id).toBe(true);
        expect(parseStageRun(JSON.parse(JSON.stringify(run)))).not.toBeNull();
      });
    }
    it(`chapter ${stage.id} preserves accumulated notes through deaths and entrance retries`,()=>{
      let run=createCampaignRun(`spatial-life-${stage.id}`,stage);
      const learned = new Set<string>();
      while(run.phase !== 'cleared' && learned.size < stage.segments.length) {
        const sceneId = run.world.segmentId;
        expect(learned.has(sceneId), `same scene failed after its intended note: ${sceneId}: ${run.statusReason}`).toBe(false);
        const intent=SPATIAL_INTENT_CASES.find(c=>c.segmentId===sceneId)!;
        if(run.phase==='blocked') run=acknowledgePresentation(abandonStage(run));
        expect(['bookmark','failed']).toContain(run.phase);
        learned.add(sceneId);
        run=writeStageProgram(run,spatialFixtureProgram(intent));
        if(run.phase==='failed') run=acknowledgePresentation(retryStage(run));
        run=settle(departStage(run),stage);
        expect(run.notebook.instructions).toHaveLength(learned.size);
      }
      expect(run.phase,run.statusReason??'unfinished').toBe('cleared');
      expect(run.clearedSegments).toHaveLength(6);
      expect(parseStageRun(JSON.parse(JSON.stringify(run)))).not.toBeNull();
    });
  }

  it('stays loadable at every step while its notes repeat across deaths and scenes', () => {
    const stage = { ...SPATIAL_STAGES[0], segments: SPATIAL_STAGES[0].segments.slice(0, 2) };
    let run = createCampaignRun('every-step', stage);
    for (const { id } of stage.segments) {
      if (run.phase === 'blocked') run = reload(abandonStage(run));
      run = writeStageProgram(acknowledgePresentation(run), spatialFixtureProgram(SPATIAL_INTENT_CASES.find((intent) => intent.segmentId === id)!));
      if (run.phase === 'failed') run = reload(retryStage(run));
      run = departStage(acknowledgePresentation(run));
      while (['running', 'waiting'].includes(run.phase)) run = reload(advanceStage(acknowledgePresentation(run), stageDynamics(stage)));
      run = acknowledgePresentation(run);
    }
    expect(run.phase).toBe('cleared');
    expect(run.notebook.deaths).toBe(1);
  });

  it('saves a jump that misses its landing as a death, and the chapter goes on', () => {
    const run = playNote('04-v2-2', [{ kind: 'action', actor: 'hero', verb: 'jump', target: '04-v2-2-exit' }]);
    expect(run.phase).toBe('failed');
    expect(run.notebook.deaths).toBe(1);
    expect(run.events.at(-1)?.motion?.kind).toBe('fall');
    expect(run.events.at(-1)?.motion?.points.at(-1)?.t).toBe(1);
    expect(reload(retryStage(run)).phase).toBe('bookmark');
  });

  it('saves a bench that one actor carries and the other sets down', () => {
    const bench = '07-v2-5-bench';
    const run = playNote('07-v2-5', [
      { kind: 'action', actor: 'hero', verb: 'hold', target: bench },
      { kind: 'action', actor: 'keeper', verb: 'hold', target: bench },
      { kind: 'action', actor: 'keeper', verb: 'take', target: bench },
      { kind: 'action', actor: 'hero', verb: 'place', target: bench, destination: '07-v2-5-gap' },
    ], ({ world }) => world.entities[bench].parent === '07-v2-5-gap');
    expect(run.world.entities[bench].parent).toBe('07-v2-5-gap');
    expect(run.world.actors.keeper.carrying).toEqual([]);
  });

  it('saves a second life that ends in the same contact at the same tick', () => {
    const stage = SPATIAL_STAGES.find(({ id }) => id === 10)!;
    const first = playNote('10-v2-1', [{ kind: 'action', actor: 'hero', verb: 'move', target: 'platform' }]);
    let second = departStage(acknowledgePresentation(reload(retryStage(first))));
    while (['running', 'waiting'].includes(second.phase)) second = reload(advanceStage(acknowledgePresentation(second), stageDynamics(stage)));

    const contacts = second.events.filter((event) => event.motion?.kind === 'crush');
    expect(contacts.map(({ attempt }) => attempt)).toEqual([1, 2]);
    expect(contacts[0].tick).toBe(contacts[1].tick);
    expect(second.phase).toBe('failed');
    expect(second.notebook.deaths).toBe(2);
  });
});
