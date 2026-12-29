/** Chapters 8 to 10: the fog signal yard, the bell tower and the warden. */
import { all, any, floor, holding, near, property, thing } from './authored.js';
import { createSpatialStage } from './stage.js';
import type { SpatialChapterDefinition, SpatialCondition, SpatialCycle, SpatialSceneDefinition } from './types';

/** A heavy arm or bell that sweeps through `nearX` one tick at a time, then hangs out of reach at `safeX` for 16 ticks. */
const swingCycle = (entity: string, nearX: number[], safeX: number, baseY: number): SpatialCycle => ({
  entity, property: 'sweepTick', values: [...nearX.map((_, index) => `near-${index}`), ...Array(16).fill('far')],
  locations: [...nearX.map((x) => ({ x, y: baseY })), ...Array(16).fill({ x: safeX, y: baseY + 1.45 })],
});
const eitherHolding = (entity: string): SpatialCondition => any(holding('hero', entity), holding('keeper', entity));
const together = (target: string): SpatialCondition => all(near('hero', target), near('keeper', target));

const fog: SpatialSceneDefinition[] = [
  {
    id: '08-v2-1', title: '안개 속 다리', goal: '안개 너머 출구로 건너가야 해요.',
    entities: [
      thing({ id: 'fog', name: '옅어지는 안개', x: 4.8, y: 2, kind: 'fog', state: { visibleRange: 1.5 } }),
      thing({ id: 'bridge', name: '굽은 돌다리', x: 8.7, y: 2.8, kind: 'bridge' }),
      thing({ id: 'cliff', name: '낭떠러지', x: 5, kind: 'gap' }),
      thing({ id: 'exit', name: '출구', x: 8.8, y: 2.8, kind: 'exit' }),
    ],
    hero: { x: 0.8, y: 0.4 },
    surfaces: [
      { from: 0, to: 3.05, y: 0.4, depth: 3.4 },
      { from: 2.55, to: 3.8, y: 0.4, endY: 1.25, z: 1.2, depth: 1 },
      { from: 3.8, to: 4.7, y: 1.25, endY: 1.85, z: 0.65, depth: 1.8 },
      { from: 4.7, to: 5.8, y: 1.85, endY: 1.65, z: -0.3, depth: 2.2 },
      { from: 5.8, to: 6.8, y: 1.65, endY: 2.3, z: -0.8, depth: 1.6 },
      { from: 6.8, to: 7.5, y: 2.3, endY: 2.8, z: 0.1, depth: 1.8 },
      { from: 7.5, to: 9.3, y: 2.8, z: 0.2, depth: 1.7 },
    ],
    bodies: [{ entity: 'bridge', width: 1.15, height: 1.5, depth: 0.85, offsetX: -6.55, offsetY: -2.4, kind: 'solid' }],
    cycles: [{ entity: 'fog', property: 'visibleRange', values: [1.5, 2.4, 3.8, 5.5, 3.8, 2.4], ticksPerValue: 2 }],
    routes: {
      bridge: [
        { x: 1.35, y: 0.4, z: 1.2 },
        { x: 2.55, y: 0.4, z: 1.2 },
        { x: 3.8, y: 1.25, z: 1.2 },
        { x: 4.7, y: 1.85, z: 0.65 },
        { x: 5.8, y: 1.65, z: -0.3 },
        { x: 6.8, y: 2.3, z: -0.8 },
        { x: 7.5, y: 2.8, z: 0.1 },
        { x: 8.7, y: 2.8, z: 0.2 },
      ],
    },
    goals: [near('hero', 'exit')],
  },
  {
    id: '08-v2-2', title: '끊긴 쪽 보기', goal: '건너편 섬에 닿아야 해요.',
    entities: [
      thing({ id: 'leftBridge', name: '왼쪽 다리', x: 2.6, y: 1.2, z: -1.2, kind: 'bridge' }),
      thing({ id: 'rightBridge', name: '오른쪽 다리', x: 8.8, y: 2.1, z: 1.2, kind: 'bridge' }),
      thing({ id: 'gap', name: '중앙 틈', x: 5, kind: 'gap' }),
      thing({ id: 'island', name: '도착 섬', x: 8.8, y: 2.1, z: 1.2, kind: 'exit' }),
    ],
    hero: { x: 4.7, y: 0.4 },
    surfaces: [
      { from: 4.2, to: 5.35, y: 0.4, depth: 3.3 },
      { from: 2.6, to: 4.2, y: 1.2, endY: 0.4, z: -1.2, depth: 1 },
      { from: 5.35, to: 7.6, y: 0.4, endY: 1.2, z: 1.2, depth: 1 },
      { from: 7.6, to: 8.6, y: 1.2, endY: 2.1, z: 1.2, depth: 1 },
      { from: 8.6, to: 9.3, y: 2.1, z: 1.2, depth: 1 },
    ],
    bodies: [],
    routes: {
      rightBridge: [{ x: 5.1, y: 0.4, z: 1.2 }, { x: 6.3, y: 0.7, z: 1.2 }, { x: 7.6, y: 1.2, z: 1.2 }, { x: 8.8, y: 2.1, z: 1.2 }],
      leftBridge: [{ x: 4.3, y: 0.4, z: -1.2 }, { x: 3.3, y: 0.8, z: -1.2 }, { x: 2.6, y: 1.2, z: -1.2 }],
    },
    goals: [near('hero', 'island')],
  },
  {
    id: '08-v2-3', title: '바람 깃발', goal: '바람길 너머로 가야 해요.',
    entities: [
      thing({ id: 'flag', name: '신호 깃발', x: 2.6, y: 2.5, kind: 'flag', state: { phase: 'flat' } }),
      thing({ id: 'wind', name: '바람길', x: 4.5, y: 0.4, kind: 'wind', state: { strength: 'strong', gustPhase: 'gust-0' } }),
      thing({ id: 'alcove', name: '시작 오목벽', x: 1.4, y: 0.4, kind: 'wall' }),
      thing({ id: 'exit', name: '출구', x: 8.7, y: 0.4, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.4 },
    surfaces: [floor(0, 9.4, 0.4)],
    bodies: [{ entity: 'wind', width: 4.4, height: 1.4, kind: 'wind', active: property('wind', 'strength', 'strong') }],
    rules: [
      {
        when: property('wind', 'gustPhase', 'lull'),
        effects: [
          { entity: 'wind', property: 'strength', value: 'weak', otherwise: 'strong' },
          { entity: 'flag', property: 'phase', value: 'drooped', otherwise: 'flat' },
        ],
      },
    ],
    cycles: [
      {
        entity: 'wind',
        property: 'gustPhase',
        values: ['gust-0', 'gust-1', 'gust-2', 'gust-3', 'gust-4', ...Array(16).fill('lull')],
      },
    ],
    goals: [near('hero', 'exit')],
  },
  {
    id: '08-v2-4', title: '등불의 윤곽', goal: '안개 속 위층에 올라가야 해요.',
    entities: [
      thing({ id: 'lantern', name: '등불', x: 1.5, y: 0.4, kind: 'lantern', movable: true, state: { lit: true, lightRadius: 2.4 } }),
      thing({ id: 'stairs', name: '안개 계단', x: 8.5, y: 3, z: 0.2, kind: 'stairs' }),
      thing({ id: 'gap', name: '옆 틈', x: 5.5, kind: 'gap' }),
      thing({ id: 'upper', name: '위층', x: 8.5, y: 3, z: 0.2, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.4 },
    surfaces: [
      { from: 0, to: 2.6, y: 0.4, depth: 3.3 },
      { from: 2.6, to: 3.55, y: 0.4, endY: 0.9, z: 1.2, depth: 1 },
      { from: 3.55, to: 4.55, y: 0.9, endY: 1.45, z: 1.2, depth: 1 },
      { from: 4.55, to: 5.55, y: 1.45, endY: 1.9, z: -0.1, depth: 2.8 },
      { from: 5.55, to: 6.6, y: 1.9, endY: 2.45, z: -0.8, depth: 1.4 },
      { from: 6.6, to: 7.6, y: 2.45, endY: 3, z: 0.2, depth: 2.2 },
      { from: 7.6, to: 9.3, y: 3, z: 0.2, depth: 1.6 },
    ],
    bodies: [],
    routes: {
      stairs: [
        { x: 2.5, y: 0.4, z: 1.2 },
        { x: 3.55, y: 0.9, z: 1.2 },
        { x: 4.55, y: 1.45, z: 1.2 },
        { x: 5.55, y: 1.9, z: -0.1 },
        { x: 6.6, y: 2.45, z: -0.8 },
        { x: 7.6, y: 3, z: 0.2 },
        { x: 8.5, y: 3, z: 0.2 },
      ],
    },
    goals: [near('hero', 'upper')],
  },
  {
    id: '08-v2-5', title: '문양이 닿는 곳', goal: '다리 너머 출구에 닿아야 해요.',
    entities: [
      thing({ id: 'window', name: '관측창', x: 2.1, y: 1.5, kind: 'window' }),
      thing({ id: 'triangle', name: '삼각 다리', x: 8.7, y: 1.25, z: 1.2, kind: 'bridge' }),
      thing({ id: 'circle', name: '원형 다리', x: 4.7, y: 2.15, z: -1.2, kind: 'bridge' }),
      thing({ id: 'exit', name: '출구', x: 8.7, y: 1.25, z: 1.2, kind: 'exit' }),
    ],
    hero: { x: 1, y: 0.5 },
    surfaces: [
      { from: 0, to: 3, y: 0.5, depth: 3.3 },
      { from: 3, to: 3.8, y: 0.5, endY: 0.9, z: 1.2, depth: 1 },
      { from: 3.8, to: 7.3, y: 0.9, z: 1.2, depth: 1 },
      { from: 7.3, to: 8.2, y: 0.9, endY: 1.25, z: 1.2, depth: 1 },
      { from: 8.2, to: 9.4, y: 1.25, z: 1.2, depth: 1 },
      { from: 3, to: 4.7, y: 2.15, z: -1.2, depth: 1 },
    ],
    bodies: [],
    routes: {
      triangle: [{ x: 2.9, y: 0.5, z: 1.2 }, { x: 3.8, y: 0.9, z: 1.2 }, { x: 7.3, y: 0.9, z: 1.2 }, { x: 8.7, y: 1.25, z: 1.2 }],
      circle: [{ x: 2.9, y: 0.5, z: -1.2 }, { x: 4.7, y: 2.15, z: -1.2 }],
    },
    goals: [near('hero', 'exit')],
  },
  {
    id: '08-v2-6', title: '출발 신호', goal: '건너편 부두로 가야 해요.',
    entities: [
      thing({ id: 'flag', name: '정박 깃발', x: 2.25, y: 1.8, kind: 'flag' }),
      thing({ id: 'boat', name: '나룻배', x: 2.8, y: 0.55, kind: 'boat', state: { docked: false } }),
      thing({ id: 'water', name: '물길', x: 5, kind: 'water' }),
      thing({ id: 'dock', name: '도착 부두', x: 8.5, y: 2.1, kind: 'exit' }),
    ],
    hero: { x: 0.8, y: 0.5 },
    surfaces: [floor(0, 2.5, 0.5), floor(7.45, 9.5, 2.1)],
    bodies: [{ entity: 'boat', width: 1.2, height: 0.25, kind: 'solid', support: true }],
    interactions: [{ kind: 'transport', entity: 'boat', from: { x: 2.8, y: 0.55 }, to: { x: 7.5, y: 2.1 }, period: 8 }],
    cycles: [
      {
        entity: 'boat',
        property: 'docked',
        values: [false, false, false, false, false, false, false, false, true, false, false, false, false, false, false, false],
      },
    ],
    goals: [near('hero', 'dock')],
  },
];

const tower: SpatialSceneDefinition[] = [
  {
    id: '09-v2-1', title: '기울어진 층계', goal: '탑의 위층으로 올라가야 해요.',
    entities: [
      thing({ id: 'wedge', name: '쐐기 받침', x: 1.5, y: 0.4, kind: 'wedge', movable: true }),
      thing({ id: 'stairs', name: '기울어진 계단', x: 3.6, y: 0.4, kind: 'stairs', state: { stable: false } }),
      thing({ id: 'upper', name: '위층', x: 8.4, y: 3.1, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.4 },
    surfaces: [
      floor(0, 3.5, 0.4),
      { from: 3.5, to: 4.2, y: 0.4, endY: 0.8, enabled: property('stairs', 'stable', true) },
      { from: 4.2, to: 5.1, y: 0.8, endY: 1.4, enabled: property('stairs', 'stable', true) },
      { from: 5.1, to: 6, y: 1.4, endY: 2, enabled: property('stairs', 'stable', true) },
      { from: 6, to: 7.2, y: 2, endY: 3.1, enabled: property('stairs', 'stable', true) },
      floor(7.2, 9.4, 3.1),
    ],
    bodies: [],
    interactions: [{ kind: 'movable', entity: 'wedge', placements: { stairs: { x: 3.2, y: 0.4 } } }],
    rules: [
      { when: near('wedge', 'stairs', 0.55), effects: [{ entity: 'stairs', property: 'stable', value: true, otherwise: false }] },
    ],
    goals: [near('hero', 'upper')],
  },
  {
    id: '09-v2-2', title: '종추의 틈', goal: '종추 너머로 가야 해요.',
    entities: [
      thing({ id: 'bell', name: '종추', x: 7.1, y: 0.4, kind: 'bell', state: { phase: 'near', sweepTick: 'near-0' } }),
      thing({ id: 'leftWall', name: '왼쪽 보호벽', x: 1.8, y: 0.4, kind: 'wall' }),
      thing({ id: 'rightWall', name: '오른쪽 보호벽', x: 7.3, y: 0.4, kind: 'wall' }),
      thing({ id: 'exit', name: '출구', x: 8.7, y: 0.4, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.4 }, ceiling: 4,
    surfaces: [floor(0, 9.4, 0.4)],
    bodies: [{ entity: 'bell', width: 1.35, height: 3.4, kind: 'crush' }],
    rules: [
      {
        when: property('bell', 'sweepTick', 'far'),
        effects: [{ entity: 'bell', property: 'phase', value: 'far', otherwise: 'near' }],
      },
    ],
    cycles: [swingCycle('bell', [7.1, 6.3, 5.5, 4.8, 4.1, 3.3, 2.7, 3.3], 4.8, 0.4)],
    goals: [near('hero', 'exit')],
  },
  {
    id: '09-v2-3', title: '이어진 풍로', goal: '다음 층으로 올라가야 해요.',
    entities: [
      thing({ id: 'panel', name: '바람판', x: 1.3, y: 0.4, kind: 'wind-panel', state: { direction: 'side' } }),
      thing({ id: 'duct', name: '연결 풍로', x: 3.2, y: 1.1, kind: 'duct' }),
      thing({ id: 'lift', name: '종탑 승강대', x: 5.1, y: 0.15, kind: 'lift', state: { arrived: false } }),
      thing({ id: 'upper', name: '위층', x: 8.4, y: 3.1, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.4 },
    surfaces: [floor(0, 4.6, 0.4), floor(5.8, 9.5, 3.1)],
    bodies: [{ entity: 'lift', width: 1.5, height: 0.25, kind: 'solid', support: true }],
    interactions: [
      {
        kind: 'control',
        entity: 'panel',
        property: 'direction',
        value: 'lift',
        offValue: 'side',
        destinations: { lift: 'lift', duct: 'lift' },
      },
      {
        kind: 'transport',
        entity: 'lift',
        from: { x: 5.1, y: 0.15 },
        to: { x: 5.1, y: 2.85 },
        period: 20,
        enabled: property('panel', 'direction', 'lift'),
      },
    ],
    cycles: [{ entity: 'lift', property: 'arrived', values: Array.from({ length: 40 }, (_, index) => index === 20) }],
    goals: [near('hero', 'upper')],
  },
  {
    id: '09-v2-4', title: '어두운 층계', goal: '등불을 가지고 층계를 올라가야 해요.',
    entities: [
      thing({ id: 'lantern', name: '등불', x: 1.4, y: 0.4, kind: 'lantern', movable: true, state: { lit: true, lightRadius: 2.4 } }),
      thing({ id: 'stairs', name: '꺾인 계단', x: 8.6, y: 3, z: 0.2, kind: 'stairs' }),
      thing({ id: 'gap', name: '어두운 틈', x: 5.2, kind: 'gap' }),
      thing({ id: 'exit', name: '출구', x: 8.6, y: 3, z: 0.2, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.4 },
    surfaces: [
      { from: 0, to: 2.6, y: 0.4, depth: 3.3 },
      { from: 2.6, to: 3.6, y: 0.4, endY: 0.95, z: 1.2, depth: 1 },
      { from: 3.6, to: 4.6, y: 0.95, endY: 1.55, z: 1.2, depth: 1 },
      { from: 4.6, to: 5.6, y: 1.55, endY: 2.1, z: -0.1, depth: 2.8 },
      { from: 5.6, to: 6.7, y: 2.1, endY: 2.55, z: -0.8, depth: 1.4 },
      { from: 6.7, to: 7.6, y: 2.55, endY: 3, z: 0.2, depth: 2.2 },
      { from: 7.6, to: 9.4, y: 3, z: 0.2, depth: 1.6 },
    ],
    bodies: [],
    routes: {
      stairs: [
        { x: 2.5, y: 0.4, z: 1.2 },
        { x: 3.6, y: 0.95, z: 1.2 },
        { x: 4.6, y: 1.55, z: 1.2 },
        { x: 5.6, y: 2.1, z: -0.1 },
        { x: 6.7, y: 2.55, z: -0.8 },
        { x: 7.6, y: 3, z: 0.2 },
        { x: 8.6, y: 3, z: 0.2 },
      ],
    },
    goals: [near('hero', 'exit')],
  },
  {
    id: '09-v2-5', title: '서로 기다리는 층', goal: '등지기와 건너편에서 만나야 해요.',
    entities: [
      thing({ id: 'handle', name: '유지 손잡이', x: 2.2, y: 1.05, kind: 'handle' }),
      thing({ id: 'bridge', name: '연결 다리', x: 5, y: 0.5, kind: 'bridge', state: { down: false } }),
      thing({ id: 'ratchet', name: '끝 고정 톱니', x: 7.1, y: 0.5, kind: 'ratchet', state: { locked: false } }),
      thing({ id: 'meeting', name: '합류 자리', x: 8.7, y: 0.5, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.4 }, keeper: { x: 1.4, y: 0.5 },
    surfaces: [
      floor(0, 2.8, 0.5),
      { from: 2.8, to: 7, y: 0.5, enabled: property('bridge', 'down', true) },
      floor(7, 9.5, 0.5),
    ],
    bodies: [],
    interactions: [{ kind: 'handle', entity: 'handle' }],
    rules: [
      {
        when: any(eitherHolding('handle'), property('ratchet', 'locked', true)),
        effects: [{ entity: 'bridge', property: 'down', value: true, otherwise: false }],
      },
      {
        when: any(near('hero', 'ratchet'), near('keeper', 'ratchet')),
        effects: [{ entity: 'ratchet', property: 'locked', value: true }],
      },
    ],
    goals: [together('meeting')],
  },
  {
    id: '09-v2-6', title: '종 위의 문', goal: '함께 종 너머의 문에 닿아야 해요.',
    entities: [
      thing({ id: 'window', name: '관측창', x: 2.1, y: 1.6, kind: 'window' }),
      thing({ id: 'bell', name: '움직이는 큰 종', x: 6.3, y: 0.4, kind: 'bell', state: { phase: 'near', sweepTick: 'near-0' } }),
      thing({ id: 'alcove', name: '중간 피난 홈', x: 7, y: 0.4, kind: 'alcove' }),
      thing({ id: 'door', name: '문', x: 8.8, y: 0.4, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.4 }, keeper: { x: 1.4, y: 0.4 }, ceiling: 4,
    surfaces: [floor(0, 9.5, 0.4)],
    bodies: [{ entity: 'bell', width: 1.7, height: 3.3, kind: 'crush' }],
    rules: [
      {
        when: property('bell', 'sweepTick', 'far'),
        effects: [{ entity: 'bell', property: 'phase', value: 'far', otherwise: 'near' }],
      },
    ],
    cycles: [swingCycle('bell', [6.3, 5.8, 5.2, 4.8, 4.2, 3.8, 3.5, 3.8], 5, 0.4)],
    goals: [together('door')],
  },
];

const warden: SpatialSceneDefinition[] = [
  {
    id: '10-v2-1', title: '팔이 비킨 자리', goal: '팔 너머 안전한 자리로 가야 해요.',
    entities: [
      thing({ id: 'arm', name: '문지기 팔', x: 7.1, y: 0.5, kind: 'arm', state: { phase: 'near', sweepTick: 'near-0' } }),
      thing({ id: 'shield', name: '시작 방패벽', x: 1.6, y: 0.5, kind: 'wall' }),
      thing({ id: 'alcove', name: '가슴 아래 홈', x: 5.5, y: 0.5, kind: 'alcove' }),
      thing({ id: 'platform', name: '오른쪽 발판', x: 8.5, y: 0.5, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.5 }, keeper: { x: 1.4, y: 0.5 }, ceiling: 4,
    surfaces: [floor(0, 9.5, 0.5)],
    bodies: [{ entity: 'arm', width: 1.4, height: 3.5, kind: 'crush' }],
    rules: [
      {
        when: property('arm', 'sweepTick', 'far'),
        effects: [{ entity: 'arm', property: 'phase', value: 'far', otherwise: 'near' }],
      },
    ],
    cycles: [swingCycle('arm', [7.1, 6.4, 5.7, 5, 4.3, 3.6, 2.7, 3.6], 4.8, 0.5)],
    goals: [together('platform')],
  },
  {
    id: '10-v2-2', title: '첫 갑옷', goal: '첫 갑옷 너머로 가야 해요.',
    entities: [
      thing({ id: 'latch', name: '갑옷 걸쇠', x: 2.8, y: 1.3, kind: 'latch', state: { unlocked: false } }),
      thing({ id: 'plate', name: '갑옷판', x: 3.5, y: 0.6, kind: 'plate', state: { down: false } }),
      thing({ id: 'gap', name: '아래 틈', x: 5.1, kind: 'gap' }),
      thing({ id: 'platform', name: '건너편 발판', x: 8.2, y: 0.9, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.6 }, keeper: { x: 1.4, y: 0.6 },
    surfaces: [
      floor(0, 3.4, 0.6),
      { from: 3.4, to: 4, y: 0.6, endY: 0.9, enabled: property('plate', 'down', true) },
      { from: 4, to: 6.95, y: 0.9, enabled: property('plate', 'down', true) },
      floor(6.95, 9.5, 0.9),
    ],
    bodies: [
      { entity: 'plate', width: 0.45, height: 3.4, kind: 'solid', kinematic: true, active: property('plate', 'down', false) },
    ],
    interactions: [{ kind: 'control', entity: 'latch', property: 'unlocked', value: true }],
    rules: [
      {
        when: property('latch', 'unlocked', true),
        effects: [{ entity: 'plate', property: 'down', value: true, otherwise: false }],
      },
    ],
    goals: [together('platform')],
  },
  {
    id: '10-v2-3', title: '뜨거운 틈', goal: '갑옷 안쪽으로 들어가야 해요.',
    entities: [
      thing({ id: 'panel', name: '냉각 바람판', x: 1.9, y: 1, kind: 'wind-panel', state: { direction: 'away' } }),
      thing({ id: 'path', name: '달아오른 갑옷길', x: 5, y: 0.7, kind: 'heated-path', state: { hot: true } }),
      thing({ id: 'shield', name: '시작 차폐벽', x: 1.4, y: 0.5, kind: 'wall' }),
      thing({ id: 'platform', name: '안쪽 발판', x: 8.5, y: 1, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.5 }, keeper: { x: 1.4, y: 0.5 },
    surfaces: [floor(0, 9.4, 0.5)],
    bodies: [{ entity: 'path', width: 4.5, height: 0.2, kind: 'heat', active: property('path', 'hot', true) }],
    interactions: [
      { kind: 'control', entity: 'panel', property: 'direction', value: 'path', offValue: 'away', destinations: { path: 'path' } },
    ],
    rules: [
      {
        when: property('panel', 'direction', 'path'),
        effects: [{ entity: 'path', property: 'hot', value: false, otherwise: true }],
      },
    ],
    goals: [together('platform')],
  },
  {
    id: '10-v2-4', title: '접힌 날개', goal: '문지기의 가슴 앞에 닿아야 해요.',
    entities: [
      thing({ id: 'panel', name: '방향 바람판', x: 2.3, y: 0.4, kind: 'wind-panel', state: { direction: 'away' } }),
      thing({ id: 'wing', name: '문지기 날개', x: 5.5, y: 1.7, kind: 'wing', state: { folded: false } }),
      thing({ id: 'cliff', name: '옆 낭떠러지', x: 6, kind: 'gap' }),
      thing({ id: 'platform', name: '가슴 앞 발판', x: 8.5, y: 3.1, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.4 }, keeper: { x: 1.4, y: 0.4 },
    surfaces: [
      floor(0, 3.5, 0.4),
      { from: 3.5, to: 4.4, y: 0.4, endY: 1, enabled: property('wing', 'folded', true) },
      { from: 4.4, to: 5.3, y: 1, endY: 1.65, enabled: property('wing', 'folded', true) },
      { from: 5.3, to: 6.2, y: 1.65, endY: 2.3, enabled: property('wing', 'folded', true) },
      { from: 6.2, to: 7.2, y: 2.3, endY: 3.1, enabled: property('wing', 'folded', true) },
      floor(7.2, 9.5, 3.1),
    ],
    bodies: [
      { entity: 'wing', width: 1.2, height: 2.5, kind: 'solid', kinematic: true, active: property('wing', 'folded', false) },
    ],
    interactions: [
      {
        kind: 'control',
        entity: 'panel',
        property: 'direction',
        value: 'hinge',
        offValue: 'away',
        destinations: { wing: 'hinge' },
      },
    ],
    rules: [
      {
        when: property('panel', 'direction', 'hinge'),
        effects: [{ entity: 'wing', property: 'folded', value: true, otherwise: false }],
      },
    ],
    goals: [together('platform')],
  },
  {
    id: '10-v2-5', title: '마지막 매듭', goal: '마지막 걸쇠를 풀어 문지기를 자유롭게 해 줘요.',
    entities: [
      thing({ id: 'ring', name: '유지 고리', x: 2.6, y: 1, kind: 'handle' }),
      thing({ id: 'rope', name: '연결 줄', x: 4.2, y: 1.8, kind: 'rope', state: { taut: false } }),
      thing({ id: 'latch', name: '마지막 걸쇠', x: 6, y: 3, kind: 'latch', state: { lowered: false, unlocked: false } }),
      thing({ id: 'chest', name: '문지기 가슴문', x: 8, y: 2, kind: 'door', state: { open: false } }),
    ],
    hero: { x: 1, y: 0.5 }, keeper: { x: 1.5, y: 0.5 },
    surfaces: [floor(0, 9.5, 0.5)],
    bodies: [],
    interactions: [
      { kind: 'handle', entity: 'ring' },
      { kind: 'control', entity: 'latch', property: 'unlocked', value: true },
    ],
    rules: [
      {
        when: eitherHolding('ring'),
        effects: [
          { entity: 'rope', property: 'taut', value: true, otherwise: false },
          { entity: 'latch', property: 'lowered', value: true, otherwise: false },
        ],
        locations: [{ entity: 'latch', x: 6, y: 1.15, otherwise: { x: 6, y: 3 } }],
      },
      {
        when: property('latch', 'unlocked', true),
        effects: [{ entity: 'chest', property: 'open', value: true, otherwise: false }],
      },
    ],
    goals: [property('chest', 'open', true)],
  },
  {
    id: '10-v2-6', title: '돌아가는 문', goal: '등지기와 함께 마지막 문을 지나야 해요.',
    entities: [
      thing({ id: 'door', name: '되감기는 마지막 문', x: 5, y: 0.5, kind: 'door', state: { open: false } }),
      thing({ id: 'outer', name: '바깥 손잡이', x: 4, y: 1.1, kind: 'handle' }),
      thing({ id: 'inner', name: '안쪽 손잡이', x: 6.1, y: 1.1, kind: 'handle' }),
      thing({ id: 'exit', name: '문 너머 자리', x: 8.5, y: 0.5, kind: 'exit' }),
    ],
    hero: { x: 0.9, y: 0.5 }, keeper: { x: 1.4, y: 0.5 }, ceiling: 4,
    surfaces: [floor(0, 9.5, 0.5)],
    bodies: [{ entity: 'door', width: 0.5, height: 3.5, kind: 'solid', kinematic: true, active: property('door', 'open', false) }],
    interactions: [
      { kind: 'door', entity: 'door', spring: true },
      { kind: 'handle', entity: 'outer' },
      { kind: 'handle', entity: 'inner' },
    ],
    rules: [
      {
        when: any(eitherHolding('outer'), eitherHolding('inner')),
        effects: [{ entity: 'door', property: 'open', value: true, otherwise: false }],
      },
    ],
    goals: [together('exit')],
  },
];

export const SPATIAL_LATE_DEFINITIONS: SpatialChapterDefinition[] = [
  { id: 8, title: '안개 신호장', objective: '안개 속 길을 확인하며 건너편으로 가요.', scenes: fog,
    story: { afterSegment: '08-v2-6', object: 'cargo-tag', text: '먼저 보고 말해 주던 네가 있었지.' } },
  { id: 9, title: '종탑의 안쪽', objective: '등지기와 함께 종탑 위로 올라가요.', scenes: tower,
    story: { afterSegment: '09-v2-6', object: 'railing-note', text: '이번에는 네가 먼저 종을 울렸네.' } },
  { id: 10, title: '돌아오지 못한 문지기', objective: '문지기를 구하고, 함께 편지를 전하러 가요.', scenes: warden,
    story: { afterSegment: '10-v2-6', object: 'letter', text: '여기까지는 내가 길을 적었어. 다음 길은 네가 골라 줘. 이제는 같이 가자.' } },
];
export const SPATIAL_LATE_STAGES = SPATIAL_LATE_DEFINITIONS.map(createSpatialStage);
