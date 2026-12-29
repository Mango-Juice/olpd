/** Chapters 5 to 7: the upside-down garden, the lantern storehouse and the balance theatre. */
import type { CampaignStageDefinition } from '../level';
import { all, any, floor, holding, near, not, property, thing } from './authored.js';
import { createSpatialStage } from './stage.js';
import type { SpatialBody, SpatialChapterDefinition, SpatialCondition, SpatialRule, SpatialSceneDefinition } from './types';

const touching = (actor: 'hero' | 'keeper', target: string, distance = 0.45) => near(actor, target, distance);
/** A mounted object must be placed, not merely carried through the same coordinates. */
const mounted = (entity: string, parent: string): SpatialCondition => ({ kind: 'parent', entity, parent });

const garden: SpatialSceneDefinition[] = [
  {
    id: '05-v2-1', title: '천장의 산책', goal: '천장 길 끝으로 가야 해요.',
    entities: [
      thing({ id: '05-v2-1-path', name: '거꾸로 난 길', x: 4.5, y: 4, kind: 'path' }),
      thing({ id: '05-v2-1-exit', name: '출구', x: 9, y: 4, kind: 'exit', state: { safe: true } }),
    ],
    hero: { x: 1.1, y: 4, capabilities: ['weight:1', 'gravity:up'] }, ceiling: 4,
    surfaces: [floor(0, 10, 4)],
    bodies: [],
    goals: [touching('hero', '05-v2-1-exit')],
  },
  {
    id: '05-v2-2', title: '천장의 가시', goal: '가시 너머로 가야 해요.',
    entities: [
      thing({ id: '05-v2-2-thorns', name: '가시덤불', x: 5, y: 4, kind: 'thorns', state: { danger: true } }),
      thing({ id: '05-v2-2-exit', name: '출구', x: 9, y: 4, kind: 'exit', state: { safe: true } }),
    ],
    hero: { x: 1.2, y: 4, capabilities: ['weight:1', 'gravity:up'] }, ceiling: 4,
    surfaces: [floor(0, 10, 4)],
    bodies: [{ entity: '05-v2-2-thorns', width: 0.85, height: 0.65, offsetY: -0.65, kind: 'spikes' }],
    goals: [touching('hero', '05-v2-2-exit')],
  },
  {
    id: '05-v2-3', title: '낮은 덩굴', goal: '덩굴 너머로 가야 해요.',
    entities: [
      thing({ id: '05-v2-3-vine', name: '낮은 덩굴', x: 5, y: 1.35, kind: 'vine', state: { danger: true } }),
      thing({ id: '05-v2-3-path', name: '안전 통로', x: 5, kind: 'path' }),
      thing({ id: '05-v2-3-exit', name: '출구', x: 9, kind: 'exit', state: { safe: true } }),
    ],
    hero: { x: 1 },
    surfaces: [floor()],
    bodies: [{ entity: '05-v2-3-vine', width: 2.15, height: 0.7, kind: 'spikes' }],
    goals: [touching('hero', '05-v2-3-exit')],
  },
  {
    id: '05-v2-4', title: '잠든 꽃', goal: '꽃밭을 지나가야 해요.',
    entities: [
      thing({ id: '05-v2-4-closed-flower', name: '닫힌 꽃', x: 3, kind: 'closed-flower' }),
      thing({ id: '05-v2-4-shelf', name: '낮은 돌시렁', x: 3.15, y: 1.55, kind: 'shelf' }),
      thing({ id: '05-v2-4-thorn', name: '가시꽃', x: 6.8, kind: 'thorn', state: { danger: true } }),
      thing({ id: '05-v2-4-exit', name: '출구', x: 9.2, kind: 'exit', state: { safe: true } }),
    ],
    hero: { x: 1 },
    surfaces: [floor()],
    bodies: [
      { entity: '05-v2-4-shelf', width: 2.1, height: 0.6, kind: 'solid' },
      { entity: '05-v2-4-thorn', width: 0.75, height: 0.8, kind: 'spikes' },
    ],
    goals: [touching('hero', '05-v2-4-exit')],
  },
  {
    id: '05-v2-5', title: '중력 문턱', goal: '아치 너머의 길 끝으로 가야 해요.',
    entities: [
      thing({ id: '05-v2-5-arch', name: '뒤집힘 아치', x: 5, y: 2, kind: 'arch', state: { gravity: 'up' } }),
      thing({ id: '05-v2-5-thorns', name: '천장 가시', x: 7.2, y: 4, kind: 'thorns', state: { danger: true } }),
      thing({ id: '05-v2-5-exit', name: '출구', x: 9.2, y: 4, kind: 'exit', state: { safe: true } }),
    ],
    hero: { x: 1 }, ceiling: 4,
    surfaces: [
      floor(0, 4),
      { from: 4, to: 4.5, y: 0, endY: 0.55 },
      { from: 4.5, to: 5, y: 0.55, endY: 2 },
      { from: 5, to: 5.5, y: 2, endY: 3.45 },
      { from: 5.5, to: 6, y: 3.45, endY: 4 },
      floor(6, 10, 4),
    ],
    bodies: [
      { entity: '05-v2-5-arch', width: 0.2, height: 0.3, offsetX: -1, offsetY: -0.45, kind: 'solid' },
      { entity: '05-v2-5-thorns', width: 0.85, height: 0.65, offsetY: -0.65, kind: 'spikes' },
    ],
    interactions: [{ kind: 'gravity', entity: '05-v2-5-arch', gravity: 'up', destinationY: 4 }],
    goals: [touching('hero', '05-v2-5-exit')],
  },
  {
    id: '05-v2-6', title: '정원의 출구', goal: '편지와 함께 정원을 나가야 해요.',
    entities: [
      thing({ id: '05-v2-6-vine', name: '낮은 가시덩굴', x: 3.6, y: 1, kind: 'vine', state: { danger: true } }),
      thing({ id: '05-v2-6-thorns', name: '바닥 가시', x: 7, kind: 'thorns', state: { danger: true } }),
      thing({ id: '05-v2-6-exit', name: '출구', x: 9.4, kind: 'exit', state: { safe: true } }),
    ],
    hero: { x: 1 },
    surfaces: [floor()],
    bodies: [
      { entity: '05-v2-6-vine', width: 1.8, height: 0.7, offsetY: 0.35, kind: 'spikes' },
      { entity: '05-v2-6-thorns', width: 0.8, height: 0.8, kind: 'spikes' },
    ],
    goals: [touching('hero', '05-v2-6-exit')],
  },
];

const lamp = (x: number, y: number, parent: string | null = null) => thing({
  id: '06-v2-lantern', name: '등불', x, y, kind: 'lantern', material: 'light', movable: true, weight: 0.2, parent, state: { lit: true, lightRadius: 1.1 },
});
const key = (x: number, y: number, parent: string | null = null) => thing({
  id: '06-v2-key', name: '놋쇠 열쇠', x, y, kind: 'key', movable: true, weight: 0.1, parent, state: { fits: 'square' },
});
const door = (id: string, name: string, x: number, y: number) => thing({
  id, name, x, y, kind: 'door', state: { open: false, locked: true, keyShape: 'square' },
});
const doorBody = (entity: string, width = 0.35, height = 4): SpatialBody => ({
  entity, width, height, kind: 'solid', active: not(property(entity, 'open', true)),
});
const lampAtExit = (exit: string) => all(touching('hero', exit), near('06-v2-lantern', exit, 0.9));

const storehouse: SpatialSceneDefinition[] = [
  {
    id: '06-v2-1', title: '어둠에 가져가기', goal: '벽감을 밝혀야 해요.',
    entities: [
      lamp(2.2, 0),
      thing({ id: '06-v2-1-alcove', name: '어두운 벽감', x: 8.2, y: 1.3, kind: 'alcove', state: { illuminated: false } }),
    ],
    hero: { x: 1 },
    surfaces: [
      floor(0, 3),
      { from: 3, to: 8.5, y: 0, endY: 1.3 },
      floor(8.5, 10, 1.3),
    ],
    bodies: [],
    interactions: [{ kind: 'movable', entity: '06-v2-lantern', pushTo: { x: 8.2, y: 1.3 } }],
    rules: [
      {
        when: near('06-v2-lantern', '06-v2-1-alcove', 1.1),
        effects: [{ entity: '06-v2-1-alcove', property: 'illuminated', value: true, otherwise: false }],
      },
    ],
    goals: [property('06-v2-1-alcove', 'illuminated', true)],
  },
  {
    id: '06-v2-2', title: '두 손으로 오르기', goal: '위 선반에 올라가야 해요.',
    entities: [
      lamp(2.2, 0, 'hero'),
      thing({ id: '06-v2-2-hook', name: '벽고리', x: 4.5, y: 1, kind: 'hook', state: { accepts: 'lantern' } }),
      thing({ id: '06-v2-2-ladder', name: '사다리', x: 5.3, kind: 'ladder' }),
      thing({ id: '06-v2-2-shelf', name: '위 선반', x: 5.8, y: 2, kind: 'shelf' }),
    ],
    hero: { x: 2.2, carrying: ['06-v2-lantern'] },
    surfaces: [floor(0, 5.5), floor(5.7, 10, 2)],
    bodies: [],
    interactions: [
      { kind: 'movable', entity: '06-v2-lantern', placements: { '06-v2-2-hook': { x: 4.5, y: 1 } } },
      { kind: 'ladder', entity: '06-v2-2-ladder', destination: '06-v2-2-shelf', freeHands: true },
    ],
    goals: [touching('hero', '06-v2-2-shelf'), mounted('06-v2-lantern', '06-v2-2-hook')],
  },
  {
    id: '06-v2-3', title: '두고 가지 않기', goal: '등불과 함께 다음 방으로 가야 해요.',
    entities: [
      lamp(4.5, 1),
      thing({ id: '06-v2-2-hook', name: '벽고리', x: 4.5, y: 1, kind: 'hook', state: { accepts: 'lantern' } }),
      thing({ id: '06-v2-3-shelf', name: '선반 받침', x: 4.8, y: 2, kind: 'shelf' }),
      thing({ id: '06-v2-3-exit', name: '출구', x: 9.1, y: 2, kind: 'exit', state: { safe: true } }),
    ],
    hero: { x: 7.5, y: 2 },
    surfaces: [floor(0, 10, 2)],
    bodies: [],
    interactions: [{ kind: 'movable', entity: '06-v2-lantern' }],
    carry: [{ from: '06-v2-lantern', to: '06-v2-lantern', location: true }],
    goals: [lampAtExit('06-v2-3-exit')],
  },
  {
    id: '06-v2-4', title: '빌리는 열쇠', goal: '열쇠를 가지고 문 너머로 가야 해요.',
    entities: [
      key(2.5, 0.5),
      door('06-v2-4-door', '자물쇠문', 5.3, 0),
      thing({ id: '06-v2-4-exit', name: '출구', x: 9, kind: 'exit', state: { safe: true } }),
    ],
    hero: { x: 1 }, ceiling: 4,
    surfaces: [floor()],
    bodies: [doorBody('06-v2-4-door')],
    interactions: [
      { kind: 'movable', entity: '06-v2-key' },
      { kind: 'door', entity: '06-v2-4-door', key: '06-v2-key' },
    ],
    goals: [touching('hero', '06-v2-4-exit'), property('06-v2-4-door', 'open', true), near('06-v2-key', '06-v2-4-exit', 0.8)],
  },
  {
    id: '06-v2-5', title: '같은 열쇠', goal: '두 문 너머로 가야 해요.',
    entities: [
      key(1, 0, 'hero'),
      door('06-v2-5-lower-door', '아래문', 3.7, 0.4),
      door('06-v2-5-upper-door', '위문', 7, 1.3),
      thing({ id: '06-v2-5-exit', name: '출구', x: 9.3, y: 2, kind: 'exit', state: { safe: true } }),
    ],
    hero: { x: 1, carrying: ['06-v2-key'] }, ceiling: 4,
    surfaces: [
      floor(0, 2.5),
      { from: 2.5, to: 9, y: 0, endY: 2 },
      floor(9, 10, 2),
    ],
    bodies: [doorBody('06-v2-5-lower-door', 0.4, 3.6), doorBody('06-v2-5-upper-door', 0.4, 2.7)],
    interactions: [
      { kind: 'movable', entity: '06-v2-key' },
      { kind: 'door', entity: '06-v2-5-lower-door', key: '06-v2-key' },
      { kind: 'door', entity: '06-v2-5-upper-door', key: '06-v2-key' },
    ],
    goals: [
      touching('hero', '06-v2-5-exit'),
      property('06-v2-5-lower-door', 'open', true),
      property('06-v2-5-upper-door', 'open', true),
    ],
  },
  {
    id: '06-v2-6', title: '불빛을 챙겨서', goal: '등불과 함께 보관소를 나가야 해요.',
    entities: [
      lamp(2.1, 0),
      key(4.1, 0.5),
      door('06-v2-6-door', '자물쇠문', 6.1, 0),
      thing({ id: '06-v2-6-exit', name: '출구', x: 9.3, kind: 'exit', state: { safe: true } }),
    ],
    hero: { x: 1 }, ceiling: 4,
    surfaces: [floor()],
    bodies: [doorBody('06-v2-6-door')],
    interactions: [
      { kind: 'movable', entity: '06-v2-lantern', placements: { '06-v2-6-door': { x: 5.6, y: 0 } } },
      { kind: 'movable', entity: '06-v2-key' },
      { kind: 'door', entity: '06-v2-6-door', key: '06-v2-key' },
    ],
    goals: [lampAtExit('06-v2-6-exit'), property('06-v2-6-door', 'open', true)],
  },
];

const curtain = (id: string, x: number) => thing({ id, name: '무대막', x, kind: 'curtain', state: { open: false, raised: false } });
const curtainBody = (entity: string): SpatialBody => ({
  entity, width: 0.4, height: 4, kind: 'solid', active: not(property(entity, 'open', true)), kinematic: true,
});
const curtainRaisedWhen = (entity: string, when: SpatialCondition): SpatialRule => ({
  when,
  effects: [
    { entity, property: 'open', value: true, otherwise: false },
    { entity, property: 'raised', value: true, otherwise: false },
  ],
});

const theatre: SpatialSceneDefinition[] = [
  {
    id: '07-v2-1', title: '첫 동행', goal: '등지기와 만나야 해요.',
    entities: [
      thing({ id: '07-v2-1-rail', name: '등지기 레일', x: 3.5, kind: 'rail' }),
      thing({ id: '07-v2-1-stage', name: '용사 무대', x: 8.5, kind: 'stage' }),
      thing({ id: '07-v2-1-meeting', name: '합류 자리', x: 7, kind: 'meeting' }),
    ],
    hero: { x: 8.5 }, keeper: { x: 1.5 },
    surfaces: [floor()],
    bodies: [{ entity: '07-v2-1-rail', width: 0.45, height: 3.45, offsetX: 2.1, offsetY: 0.55, kind: 'solid' }],
    goals: [touching('hero', '07-v2-1-meeting', 0.7), touching('keeper', '07-v2-1-meeting', 0.7)],
  },
  {
    id: '07-v2-2', title: '잡고 있기', goal: '등지기가 무대막을 들어 줘야 해요.',
    entities: [
      thing({ id: '07-v2-2-rail', name: '등지기 전용 레일', x: 2.5, kind: 'rail' }),
      thing({ id: '07-v2-2-handle', name: '당김 손잡이', x: 3.2, kind: 'handle', state: { held: false } }),
      curtain('07-v2-2-curtain', 6.2),
      thing({ id: '07-v2-2-passage', name: '통과 자리', x: 7.8, kind: 'passage' }),
    ],
    hero: { x: 5 }, keeper: { x: 1.5 }, ceiling: 4,
    surfaces: [floor()],
    bodies: [
      curtainBody('07-v2-2-curtain'),
      { entity: '07-v2-2-rail', width: 0.45, height: 3.45, offsetX: 1.7, offsetY: 0.55, kind: 'solid' },
    ],
    interactions: [{ kind: 'handle', entity: '07-v2-2-handle' }],
    rules: [curtainRaisedWhen('07-v2-2-curtain', holding('keeper', '07-v2-2-handle'))],
    goals: [property('07-v2-2-curtain', 'open', true), holding('keeper', '07-v2-2-handle')],
  },
  {
    id: '07-v2-3', title: '내가 지나간 뒤', goal: '용사도 건너가고, 등지기도 자유로워져야 해요.',
    entities: [
      thing({ id: '07-v2-3-handle', name: '당김 손잡이', x: 2.5, kind: 'handle', state: { held: true, heldBy: 'keeper' } }),
      curtain('07-v2-3-curtain', 5.2),
      thing({ id: '07-v2-3-arrival', name: '도착 자리', x: 8.4, kind: 'arrival' }),
    ],
    hero: { x: 4 }, keeper: { x: 2.5, holding: '07-v2-3-handle' }, ceiling: 4,
    surfaces: [floor()],
    bodies: [curtainBody('07-v2-3-curtain')],
    interactions: [{ kind: 'handle', entity: '07-v2-3-handle' }],
    rules: [curtainRaisedWhen('07-v2-3-curtain', holding('keeper', '07-v2-3-handle'))],
    goals: [touching('hero', '07-v2-3-arrival'), not(holding('keeper', '07-v2-3-handle'))],
  },
  {
    id: '07-v2-4', title: '역할 바꾸기', goal: '이번엔 등지기를 막 너머로 보내야 해요.',
    entities: [
      thing({ id: '07-v2-4-handle', name: '당김 손잡이', x: 2.5, kind: 'handle', state: { held: false } }),
      curtain('07-v2-4-curtain', 5.7),
      thing({ id: '07-v2-4-rail', name: '등지기 레일', x: 6, kind: 'rail' }),
      thing({ id: '07-v2-4-arrival', name: '도착 자리', x: 8.5, kind: 'arrival' }),
    ],
    hero: { x: 2.2 }, keeper: { x: 4 }, ceiling: 4,
    surfaces: [floor()],
    bodies: [
      curtainBody('07-v2-4-curtain'),
      { entity: '07-v2-4-rail', width: 0.45, height: 3.45, offsetX: 0.8, offsetY: 0.55, kind: 'solid' },
    ],
    interactions: [{ kind: 'handle', entity: '07-v2-4-handle' }],
    rules: [curtainRaisedWhen('07-v2-4-curtain', holding('hero', '07-v2-4-handle'))],
    goals: [touching('keeper', '07-v2-4-arrival'), holding('hero', '07-v2-4-handle')],
  },
  {
    id: '07-v2-5', title: '함께 나르기', goal: '함께 건너편으로 가야 해요.',
    entities: [
      thing({ id: '07-v2-5-bench', name: '긴 의자', x: 3, y: 0.2, kind: 'bench', movable: true, state: { bridge: true } }),
      thing({ id: '07-v2-5-gap', name: '넓은 틈', x: 5.8, kind: 'gap' }),
      thing({ id: '07-v2-5-bank', name: '건너편 무대', x: 8.6, kind: 'bank' }),
    ],
    hero: { x: 4.2 }, keeper: { x: 1.8 },
    surfaces: [
      floor(0, 4.4),
      floor(7.2, 7.75),
      { from: 7.75, to: 8.2, y: 0.42, endY: 0 },
      floor(8.2, 10),
      { from: 4.4, to: 7.75, y: 0.42, enabled: mounted('07-v2-5-bench', '07-v2-5-gap') },
    ],
    bodies: [
      {
        entity: '07-v2-5-bench',
        width: 3.3,
        height: 0.22,
        kind: 'solid',
        support: true,
        active: mounted('07-v2-5-bench', '07-v2-5-gap'),
      },
    ],
    interactions: [{ kind: 'movable', entity: '07-v2-5-bench', placements: { '07-v2-5-gap': { x: 5.8, y: 0.2 } }, joint: true }],
    goals: [mounted('07-v2-5-bench', '07-v2-5-gap'), touching('hero', '07-v2-5-bank'), touching('keeper', '07-v2-5-bank')],
  },
  {
    id: '07-v2-6', title: '둘이 도착하기', goal: '등지기와 함께 극장을 나가야 해요.',
    entities: [
      curtain('07-v2-6-curtain', 5.5),
      thing({ id: '07-v2-6-rope', name: '당김 손잡이', x: 2.4, kind: 'rope', state: { held: true, heldBy: 'keeper' } }),
      thing({ id: '07-v2-6-weight', name: '황동 평형추', x: 3.6, kind: 'weight', movable: true, state: { heavy: true } }),
      thing({ id: '07-v2-6-exit', name: '출구', x: 9.2, kind: 'exit', state: { safe: true } }),
    ],
    hero: { x: 3.2 }, keeper: { x: 2.4, holding: '07-v2-6-rope' }, ceiling: 4,
    surfaces: [floor()],
    bodies: [curtainBody('07-v2-6-curtain')],
    interactions: [
      { kind: 'handle', entity: '07-v2-6-rope' },
      { kind: 'movable', entity: '07-v2-6-weight', placements: { '07-v2-6-rope': { x: 2.4, y: 0.7 } } },
    ],
    rules: [
      curtainRaisedWhen('07-v2-6-curtain', any(holding('keeper', '07-v2-6-rope'), mounted('07-v2-6-weight', '07-v2-6-rope'))),
    ],
    goals: [
      mounted('07-v2-6-weight', '07-v2-6-rope'),
      not(holding('keeper', '07-v2-6-rope')),
      touching('hero', '07-v2-6-exit'),
      touching('keeper', '07-v2-6-exit'),
    ],
  },
];

export const SPATIAL_MIDDLE_DEFINITIONS: readonly SpatialChapterDefinition[] = [
  { id: 5, title: '뒤집힌 정원', objective: '뒤집힌 정원을 지나 다음 문을 찾아요.', scenes: garden, story: { afterSegment: '05-v2-6', object: '동행 자리의 벽화', text: '화분은 거꾸로 자라도, 곁에 있던 자리는 그대로다.' } },
  { id: 6, title: '등불 보관소', objective: '등불을 챙겨 어두운 보관소를 빠져나가요.', scenes: storehouse, story: { afterSegment: '06-v2-6', object: '두 사람 몫의 낡은 찻잔', text: '하나는 늘 돌아올 사람 몫으로 비워 두었다.' } },
  { id: 7, title: '평형 인형극장', objective: '등지기와 함께 극장을 빠져나가야 해요.', scenes: theatre, story: { afterSegment: '07-v2-6', object: '두 인형의 그림자극', text: '한 손이 막을 들면, 다른 손은 길을 건넜다.' } },
];
export const SPATIAL_MIDDLE_STAGES: readonly CampaignStageDefinition[] = SPATIAL_MIDDLE_DEFINITIONS.map(createSpatialStage);
