/** Chapters 2 to 4: the rainy corridor, the clockwork kitchen and the wind forge. */
import type { CampaignStageDefinition } from '../level';
import { all, at, carrying, floor, not, property, thing } from './authored.js';
import { createSpatialStage } from './stage.js';
import type { SpatialChapterDefinition } from './types';

const rain: SpatialChapterDefinition = {
  id: 2, title: '비에 잠긴 회랑', objective: '편지를 젖지 않게 지키며 회랑을 건너야 해요.',
  story: { afterSegment: '02-v2-6', object: '02-v2-6-exit', text: '회랑 끝의 낮은 우비 걸이 두 개. “왼쪽 고리는 늘 비워 뒀던 것 같은데.”' },
  scenes: [
    {
      id: '02-v2-1', title: '막힌 빗길', goal: '편지와 함께 회랑을 건너야 해요.',
      entities: [
        thing({ id: '02-v2-1-box', name: '짐상자', x: 3.5, kind: 'crate', publicKind: 'box', material: 'wood', movable: true, weight: 2, reach: 2 }),
        thing({ id: '02-v2-1-exit', name: '출구', x: 9, kind: 'exit' }),
      ],
      hero: { x: 0.8 }, ceiling: 1.25,
      surfaces: [
        { from: 0, to: 10, y: 0, depth: 2 },
        { from: 2.5, to: 4.5, y: 0, z: 1.4, depth: 1.5 },
      ],
      bodies: [{ entity: '02-v2-1-box', width: 1.25, height: 1.1, kind: 'solid', support: true, depth: 0.8 }],
      interactions: [{ kind: 'movable', entity: '02-v2-1-box', pushTo: { x: 3.5, y: 0, z: 1.4 } }],
      goals: [at('hero', 9)],
      hints: ['상자 옆의 마른 빈자리가 보여요.', '상자가 길의 폭을 막고 있어요.', '상자를 뒤쪽 빈자리로 밀어 길을 열어 보세요.'],
    },
    {
      id: '02-v2-2', title: '높은 창', goal: '높은 창가에 올라가야 해요.',
      entities: [
        thing({ id: '02-v2-2-box', name: '나무상자', x: 2, kind: 'crate', publicKind: 'box', material: 'wood', movable: true, weight: 2 }),
        thing({ id: '02-v2-2-window', name: '높은 창', x: 8, y: 2.35, kind: 'exit', publicKind: 'window' }),
      ],
      hero: { x: 0.8 },
      surfaces: [floor(0, 8), floor(8, 10, 2.35)],
      bodies: [
        { entity: '02-v2-2-box', width: 1.1, height: 1.2, kind: 'solid', support: true },
        { entity: '02-v2-2-window', width: 0.25, height: 2.35, kind: 'solid', offsetX: 0.5, offsetY: -2.35 },
      ],
      interactions: [{ kind: 'movable', entity: '02-v2-2-box', pushTo: { x: 7.15, y: 0 } }],
      goals: [at('hero', 8, 2.35, 0.8)],
      hints: ['창 아래에는 상자만 한 마른 자국이 있어요.', '맨바닥에서는 창턱에 손이 닿지 않아요.', '상자를 창 아래 두고 발판으로 삼아 보세요.'],
    },
    {
      id: '02-v2-3', title: '끊긴 바닥', goal: '편지와 함께 건너편으로 가야 해요.',
      entities: [
        thing({ id: '02-v2-3-plank', name: '긴 널빤지', x: 1.8, kind: 'plank', material: 'wood', movable: true, weight: 2 }),
        thing({ id: '02-v2-3-gap', name: '깊은 바닥 틈', x: 4.9, y: -0.3, kind: 'gap' }),
        thing({ id: '02-v2-3-bank', name: '건너편 돌턱', x: 8.7, kind: 'exit', publicKind: 'bank' }),
      ],
      hero: { x: 0.8 },
      surfaces: [
        floor(0, 3.25),
        floor(6.55, 10),
        { from: 3.25, to: 6.55, y: 0.16, enabled: at('02-v2-3-plank', 4.9) },
      ],
      bodies: [{ entity: '02-v2-3-plank', width: 3.9, height: 0.16, kind: 'solid', support: true }],
      interactions: [
        { kind: 'movable', entity: '02-v2-3-plank', pushTo: { x: 4.9, y: 0 }, placements: { '02-v2-3-gap': { x: 4.9, y: 0 } } },
      ],
      goals: [at('hero', 8.7)],
      hints: ['두 돌턱에 밝은 받침면이 있어요.', '널빤지는 틈보다 길어요.', '양 끝이 돌턱에 닿도록 널빤지를 놓아 보세요.'],
    },
    {
      id: '02-v2-4', title: '떠 있는 발판', goal: '편지와 함께 물 건너로 가야 해요.',
      entities: [
        thing({ id: '02-v2-4-cork', name: '코르크 발판', x: 5.2, kind: 'platform', material: 'cork' }),
        thing({ id: '02-v2-4-pool', name: '깊은 물길', x: 5.2, y: -0.1, kind: 'water', material: 'water' }),
        thing({ id: '02-v2-4-bank', name: '건너편 돌턱', x: 8.7, kind: 'exit', publicKind: 'bank' }),
      ],
      hero: { x: 2.8 },
      surfaces: [floor(0, 3), floor(7.4, 10)],
      bodies: [
        { entity: '02-v2-4-cork', width: 1.5, height: 0.15, kind: 'solid', support: true },
        { entity: '02-v2-4-pool', width: 4.2, height: 0.18, kind: 'water' },
      ],
      goals: [at('hero', 8.7)],
      hints: ['발판이 가까운 턱과 먼 턱 사이를 흔들려요.', '한 번에 건너뛰기에는 물길이 길어요.', '가까워졌을 때 딛고 반대편에서 내려 보세요.'],
    },
    {
      id: '02-v2-5', title: '잠긴 아래 계단', goal: '아래 계단으로 내려가야 해요.',
      entities: [
        thing({ id: '02-v2-5-drain', name: '배수 덮개', x: 2.2, kind: 'handle', publicKind: 'drain-cover', state: { open: false } }),
        thing({ id: '02-v2-5-pool', name: '고인 물', x: 6, kind: 'water', material: 'water', state: { drained: false } }),
        thing({ id: '02-v2-5-stairs', name: '아래 계단', x: 8.6, y: -1, kind: 'exit', publicKind: 'stairs' }),
      ],
      hero: { x: 0.8 },
      surfaces: [
        floor(0, 5.2),
        { from: 5.2, to: 8.6, y: 0, endY: -1, enabled: property('02-v2-5-pool', 'drained', true) },
        floor(8.6, 10, -1),
      ],
      bodies: [
        { entity: '02-v2-5-pool', width: 3.4, height: 1.1, kind: 'water', active: not(property('02-v2-5-pool', 'drained', true)) },
      ],
      interactions: [{ kind: 'handle', entity: '02-v2-5-drain' }],
      rules: [
        {
          when: property('02-v2-5-drain', 'open', true),
          effects: [{ entity: '02-v2-5-pool', property: 'drained', value: true, otherwise: false }],
        },
      ],
      goals: [at('hero', 8.6, -1, 0.8)],
      hints: ['배수 덮개 손잡이는 물 밖에 있어요.', '물 아래에 계단이 이어져 있어요.', '먼저 덮개를 열어 물을 빼 보세요.'],
    },
    {
      id: '02-v2-6', title: '처진 다리', goal: '편지와 함께 회랑을 나가야 해요.',
      entities: [
        thing({ id: '02-v2-6-box', name: '받침 상자', x: 1.9, kind: 'crate', publicKind: 'box', material: 'wood', movable: true, weight: 2 }),
        thing({ id: '02-v2-6-bridge', name: '처진 목교', x: 5, y: 1, kind: 'bridge', material: 'wood', state: { supported: false } }),
        thing({ id: '02-v2-6-entrance', name: '다리 시작 턱', x: 2, kind: 'path' }),
        thing({ id: '02-v2-6-exit', name: '출구', x: 9, y: 1.2, kind: 'exit' }),
      ],
      hero: { x: 0.8 },
      surfaces: [
        floor(0, 5.6),
        { from: 2.2, to: 3.1, y: 0, endY: 1.2, enabled: property('02-v2-6-bridge', 'supported', true) },
        floor(7.1, 10, 1.2),
        { from: 3.1, to: 7.1, y: 1.2, enabled: property('02-v2-6-bridge', 'supported', true) },
      ],
      bodies: [
        { entity: '02-v2-6-box', width: 1.05, height: 1, kind: 'solid', support: true },
        {
          entity: '02-v2-6-bridge',
          width: 3.6,
          height: 0.2,
          kind: 'solid',
          offsetX: 0.2,
          support: true,
          active: property('02-v2-6-bridge', 'supported', true),
        },
      ],
      interactions: [{ kind: 'movable', entity: '02-v2-6-box', pushTo: { x: 5, y: 0 } }],
      rules: [
        {
          when: at('02-v2-6-box', 5),
          effects: [{ entity: '02-v2-6-bridge', property: 'supported', value: true, otherwise: false }],
        },
      ],
      goals: [at('hero', 9, 1.2)],
      hints: ['다리 중앙 아래에 빈 받침 자국이 있어요.', '상자의 높이가 다리 아래 공간과 비슷해요.', '상자를 중앙 아래로 밀어 넣어 보세요.'],
    },
  ],
};

const kitchen: SpatialChapterDefinition = {
  id: 3, title: '태엽 부엌', objective: '멈춰 선 부엌을 지나 편지의 길을 찾아요.',
  story: { afterSegment: '03-v2-6', object: '03-v2-6-exit', text: '식탁 아래 반으로 접힌 낡은 냅킨. “누군가는 내가 천천히 먹을 때까지 늘 기다려 줬다.”' },
  scenes: [
    {
      id: '03-v2-1', title: '숨 쉬는 배출구', goal: '편지와 함께 부엌 안으로 가야 해요.',
      entities: [
        thing({ id: '03-v2-1-steam', name: '김 분출구', x: 4.2, kind: 'vent', state: { active: true } }),
        thing({ id: '03-v2-1-exit', name: '출구', x: 9, kind: 'exit' }),
      ],
      hero: { x: 2.7 }, ceiling: 2.1,
      surfaces: [floor()],
      bodies: [
        { entity: '03-v2-1-steam', width: 1.3, height: 1.9, kind: 'steam', active: property('03-v2-1-steam', 'active', true) },
      ],
      cycles: [{ entity: '03-v2-1-steam', property: 'active', values: [true, true, ...Array(14).fill(false)] }],
      goals: [at('hero', 9)],
      hints: ['관이 떨다 멎는 순간이 있어요.', '분출구가 통로 전높이를 채워요.', '김이 완전히 멎을 때 지나가 보세요.'],
    },
    {
      id: '03-v2-2', title: '오븐의 박자', goal: '오븐 안의 빵을 꺼내야 해요.',
      entities: [
        thing({ id: '03-v2-2-oven', name: '태엽 오븐', x: 7.8, kind: 'oven', state: { open: false } }),
        thing({ id: '03-v2-2-bread', name: '빵', x: 8.2, y: 0.8, kind: 'object', publicKind: 'bread', material: 'wood', movable: true, weight: 0.3 }),
      ],
      hero: { x: 6.2 },
      surfaces: [floor()],
      bodies: [
        { entity: '03-v2-2-oven', width: 1.1, height: 1.3, kind: 'solid', active: not(property('03-v2-2-oven', 'open', true)) },
      ],
      cycles: [{ entity: '03-v2-2-oven', property: 'open', values: [false, false, ...Array(12).fill(true)] }],
      goals: [carrying('hero', '03-v2-2-bread')],
      hints: ['오븐 문이 일정한 간격으로 열려요.', '빵은 열린 문 너머 손이 닿는 선반에 있어요.', '문이 열린 동안 빵을 집어 보세요.'],
    },
    {
      id: '03-v2-3', title: '오르내리는 집게', goal: '집게 너머로 가야 해요.',
      entities: [
        thing({ id: '03-v2-3-claw', name: '넓은 집게', x: 4.7, y: 0.1, kind: 'claw', state: { raised: false } }),
        thing({ id: '03-v2-3-exit', name: '출구', x: 9, kind: 'exit' }),
      ],
      hero: { x: 3.1 },
      surfaces: [floor()],
      bodies: [{ entity: '03-v2-3-claw', width: 1.5, height: 1.9, kind: 'crush' }],
      cycles: [
        {
          entity: '03-v2-3-claw',
          property: 'raised',
          values: [false, false, ...Array(12).fill(true)],
          locations: [{ x: 4.7, y: 0.1 }, { x: 4.7, y: 0.1 }, ...Array(12).fill({x:4.7,y:2.1})],
        },
      ],
      goals: [at('hero', 9)],
      hints: ['집게는 올라간 뒤 잠시 머물러요.', '아래로 내려온 날은 바닥 가까이 닿아요.', '집게가 위에 머무를 때 지나가 보세요.'],
    },
    {
      id: '03-v2-4', title: '부푸는 디딤돌', goal: '위 선반에 올라가야 해요.',
      entities: [
        thing({ id: '03-v2-4-dough', name: '부푸는 반죽', x: 5.8, kind: 'platform', publicKind: 'dough', material: 'cloth', state: { raised: false } }),
        thing({ id: '03-v2-4-shelf', name: '위 선반', x: 8, y: 2.35, kind: 'exit', publicKind: 'shelf' }),
      ],
      hero: { x: 4.5 },
      surfaces: [floor(0, 8), floor(8, 10, 2.35)],
      bodies: [
        {
          entity: '03-v2-4-dough',
          width: 1.5,
          height: 0.55,
          kind: 'solid',
          support: true,
          active: not(property('03-v2-4-dough', 'raised', true)),
        },
        {
          entity: '03-v2-4-dough',
          width: 1.5,
          height: 1.2,
          kind: 'solid',
          support: true,
          active: property('03-v2-4-dough', 'raised', true),
        },
      ],
      cycles: [{ entity: '03-v2-4-dough', property: 'raised', values: [false, false, ...Array(14).fill(true)] }],
      goals: [at('hero', 8, 2.35, 0.8)],
      hints: ['반죽이 천천히 위로 부풀어요.', '맨바닥에서는 선반 턱에 닿지 않아요.', '부푼 반죽을 딛고 선반으로 올라가 보세요.'],
    },
    {
      id: '03-v2-5', title: '다가오는 쟁반', goal: '건너편 식탁으로 가야 해요.',
      entities: [
        thing({ id: '03-v2-5-tray', name: '이동 쟁반', x: 3.1, kind: 'platform', publicKind: 'tray', state: { position: 'near' } }),
        thing({ id: '03-v2-5-table', name: '건너편 식탁', x: 9, kind: 'exit' }),
      ],
      hero: { x: 2.1 },
      surfaces: [floor(0, 3), floor(7.8, 10)],
      bodies: [{ entity: '03-v2-5-tray', width: 1.6, height: 0.15, kind: 'solid', support: true }],
      interactions: [{ kind: 'transport', entity: '03-v2-5-tray', from: { x: 3.1, y: 0 }, to: { x: 7.7, y: 0 }, period: 10 }],
      goals: [at('hero', 9)],
      hints: ['쟁반이 양쪽 턱 앞에서 잠깐 멈춰요.', '구덩이는 한 번에 넘기엔 길어요.', '가까이 온 쟁반에 타고 반대편에서 내려 보세요.'],
    },
    {
      id: '03-v2-6', title: '김 사이의 배달', goal: '편지와 함께 부엌을 나가야 해요.',
      entities: [
        thing({ id: '03-v2-6-steam', name: '김 분출구', x: 2.05, kind: 'vent', state: { active: true } }),
        thing({ id: '03-v2-6-tray', name: '이동 쟁반', x: 3.5, kind: 'platform', publicKind: 'tray', state: { position: 'near' } }),
        thing({ id: '03-v2-6-exit', name: '출구', x: 9, kind: 'exit' }),
        thing({ id: '03-v2-6-gap', name: '태엽 구덩이', x: 3, y: -0.3, kind: 'gap' }),
      ],
      hero: { x: 1.1 }, ceiling: 2.3,
      surfaces: [floor(0, 3.3), floor(7.8, 10)],
      bodies: [
        { entity: '03-v2-6-steam', width: 0.85, height: 1.9, kind: 'steam', active: property('03-v2-6-steam', 'active', true) },
        { entity: '03-v2-6-tray', width: 1.6, height: 0.15, kind: 'solid', support: true },
      ],
      interactions: [{ kind: 'transport', entity: '03-v2-6-tray', from: { x: 3.5, y: 0 }, to: { x: 7.7, y: 0 }, period: 6 }],
      cycles: [{ entity: '03-v2-6-steam', property: 'active', values: [true, true, ...Array(28).fill(false)] }],
      goals: [at('hero', 9)],
      hints: ['김과 쟁반은 서로 다른 박자로 움직여요.', '김 뒤에서 쟁반이 출발해요.', '김이 멎으면 가까운 쟁반에 타고 건너가 보세요.'],
    },
  ],
};

const forge: SpatialChapterDefinition = {
  id: 4, title: '바람 대장간', objective: '바람을 빌려 대장간 위쪽으로 올라가요.',
  story: { afterSegment: '04-v2-6', object: '04-v2-6-exit', text: '풍로 옆에 겹친 작은 두 손자국. “이건 혼자 들면 자꾸 기울었는데.”' },
  scenes: [
    {
      id: '04-v2-1', title: '잠든 풍차', goal: '잠든 풍차를 깨워야 해요.',
      entities: [
        thing({ id: '04-v2-1-vane', name: '바람판', x: 2, kind: 'control', publicKind: 'vane', state: { route: 'upper' } }),
        thing({ id: '04-v2-1-windmill', name: '잠든 풍차', x: 7, y: 2.3, kind: 'windmill', state: { spinning: false } }),
      ],
      hero: { x: 0.8 },
      surfaces: [floor()],
      bodies: [{ entity: '04-v2-1-windmill', width: 1.4, height: 1.5, kind: 'solid', offsetY: -0.75 }],
      interactions: [{ kind: 'control', entity: '04-v2-1-vane', property: 'route', value: 'windmill', offValue: 'upper' }],
      rules: [
        {
          when: property('04-v2-1-vane', 'route', 'windmill'),
          effects: [{ entity: '04-v2-1-windmill', property: 'spinning', value: true, otherwise: false }],
        },
      ],
      goals: [property('04-v2-1-windmill', 'spinning', true)],
      hints: ['바람판에서 두 관선이 갈라져요.', '풍차 쪽 관선의 천은 움직이지 않아요.', '바람판을 풍차 관선으로 맞춰 보세요.'],
    },
    {
      id: '04-v2-2', title: '바람 승강판', goal: '위층에 올라가야 해요.',
      entities: [
        thing({ id: '04-v2-2-vane', name: '바람판', x: 4.2, kind: 'control', publicKind: 'vane', state: { route: 'upper' } }),
        thing({ id: '04-v2-2-lift', name: '승강판', x: 5.8, kind: 'platform', publicKind: 'lift', state: { powered: false } }),
        thing({ id: '04-v2-2-exit', name: '위층', x: 8.7, y: 3, kind: 'exit', publicKind: 'upper-floor' }),
      ],
      hero: { x: 3.5 },
      surfaces: [floor(0, 8.4), floor(8.4, 10, 3)],
      bodies: [{ entity: '04-v2-2-lift', width: 1.5, height: 0.15, kind: 'solid', support: true }],
      interactions: [
        { kind: 'control', entity: '04-v2-2-vane', property: 'route', value: 'lift', offValue: 'upper' },
        {
          kind: 'transport',
          entity: '04-v2-2-lift',
          from: { x: 5.8, y: 0 },
          to: { x: 7.9, y: 3 },
          period: 10,
          enabled: property('04-v2-2-lift', 'powered', true),
        },
      ],
      rules: [
        {
          when: property('04-v2-2-vane', 'route', 'lift'),
          effects: [{ entity: '04-v2-2-lift', property: 'powered', value: true, otherwise: false }],
        },
      ],
      goals: [at('hero', 8.7, 3, 0.7)],
      hints: ['바람판 아래 관선이 승강판 풍낭까지 이어져요.', '바람이 없으면 승강판이 레일 아래에 머물러요.', '바람길을 승강판에 맞추고 올라타 보세요.'],
    },
    {
      id: '04-v2-3', title: '뜨거운 길', goal: '철판 너머로 가야 해요.',
      entities: [
        thing({ id: '04-v2-3-fan', name: '찬바람 송풍기', x: 1.7, kind: 'control', publicKind: 'fan', state: { on: false } }),
        thing({ id: '04-v2-3-hotplate', name: '뜨거운 철판', x: 5, kind: 'heat', publicKind: 'plate', state: { cooled: false } }),
        thing({ id: '04-v2-3-exit', name: '출구', x: 9, kind: 'exit' }),
      ],
      hero: { x: 0.8 }, ceiling: 2,
      surfaces: [floor()],
      bodies: [
        {
          entity: '04-v2-3-hotplate',
          width: 3.4,
          height: 0.15,
          kind: 'heat',
          active: not(property('04-v2-3-hotplate', 'cooled', true)),
        },
      ],
      interactions: [{ kind: 'control', entity: '04-v2-3-fan', property: 'on', value: true, offValue: false }],
      rules: [
        {
          when: property('04-v2-3-fan', 'on', true),
          delayTicks: 3,
          effects: [{ entity: '04-v2-3-hotplate', property: 'cooled', value: true, otherwise: false }],
        },
      ],
      goals: [at('hero', 9)],
      hints: ['송풍기의 천 리본은 늘어져 있어요.', '철판의 붉은 빛이 길 전체를 덮어요.', '송풍기를 켜고 붉은 기운이 사라질 때까지 기다려 보세요.'],
    },
    {
      id: '04-v2-4', title: '회전날개 통로', goal: '날개 너머로 가야 해요.',
      entities: [
        thing({ id: '04-v2-4-vane', name: '바람판', x: 1.7, kind: 'control', publicKind: 'vane', state: { route: 'blades' } }),
        thing({ id: '04-v2-4-blades', name: '회전날개', x: 5, kind: 'blades', state: { spinning: true } }),
        thing({ id: '04-v2-4-exit', name: '출구', x: 9, kind: 'exit' }),
      ],
      hero: { x: 0.8 }, ceiling: 2.2,
      surfaces: [floor()],
      bodies: [{ entity: '04-v2-4-blades', width: 1.4, height: 2, kind: 'crush' }],
      interactions: [{ kind: 'control', entity: '04-v2-4-vane', property: 'route', value: 'bypass', offValue: 'blades' }],
      rules: [
        {
          when: property('04-v2-4-vane', 'route', 'bypass'),
          delayTicks: 3,
          effects: [{ entity: '04-v2-4-blades', property: 'spinning', value: false, otherwise: true }],
          locations: [{ entity: '04-v2-4-blades', x: 5, y: 2.1, otherwise: { x: 5, y: 0 } }],
        },
      ],
      goals: [at('hero', 9)],
      hints: ['우회 관선의 천은 멈춰 있어요.', '날개는 통로 아래까지 훑어요.', '바람을 우회시키고 날개가 완전히 멎을 때 지나가 보세요.'],
    },
    {
      id: '04-v2-5', title: '붙잡아 둔 바람', goal: '다음 방으로 바람이 흐르게 해야 해요.',
      entities: [
        thing({ id: '04-v2-5-door', name: '풍로문', x: 4.3, kind: 'door', state: { open: false, latched: false, flowing: false } }),
        thing({ id: '04-v2-5-latch', name: '걸쇠', x: 5.15, kind: 'control', publicKind: 'latch', state: { engaged: false } }),
      ],
      hero: { x: 0.8 },
      surfaces: [floor()],
      bodies: [
        { entity: '04-v2-5-door', width: 0.5, height: 1.8, kind: 'solid', active: not(property('04-v2-5-door', 'open', true)) },
      ],
      interactions: [
        { kind: 'door', entity: '04-v2-5-door', spring: true },
        { kind: 'control', entity: '04-v2-5-latch', property: 'engaged', value: true, offValue: false },
      ],
      rules: [
        {
          when: all(property('04-v2-5-door', 'open', true), property('04-v2-5-latch', 'engaged', true)),
          effects: [
            { entity: '04-v2-5-door', property: 'latched', value: true, otherwise: false },
            { entity: '04-v2-5-door', property: 'flowing', value: true, otherwise: false },
          ],
        },
      ],
      goals: [
        all(
          property('04-v2-5-door', 'open', true),
          property('04-v2-5-door', 'latched', true),
          property('04-v2-5-door', 'flowing', true),
        ),
      ],
      hints: ['문이 열린 자리의 벽 홈에 걸쇠가 있어요.', '문을 놓으면 스프링이 되돌려요.', '문을 당겨 연 자리에서 걸쇠를 맞물려 보세요.'],
    },
    {
      id: '04-v2-6', title: '이어진 바람', goal: '편지와 함께 대장간을 나가야 해요.',
      entities: [
        thing({ id: '04-v2-6-duct', name: '고정 바람관', x: 1.7, y: 1, kind: 'vent', publicKind: 'duct', state: { flowing: true } }),
        thing({ id: '04-v2-6-lift', name: '승강판', x: 5.8, kind: 'platform', publicKind: 'lift', state: { powered: false } }),
        thing({ id: '04-v2-6-exit', name: '출구', x: 8.7, y: 3, kind: 'exit' }),
      ],
      hero: { x: 4.7 },
      surfaces: [floor(0, 8.4), floor(8.4, 10, 3)],
      bodies: [{ entity: '04-v2-6-lift', width: 1.5, height: 0.15, kind: 'solid', support: true }],
      interactions: [
        {
          kind: 'transport',
          entity: '04-v2-6-lift',
          from: { x: 5.8, y: 0 },
          to: { x: 7.9, y: 3 },
          period: 10,
          enabled: property('04-v2-6-lift', 'powered', true),
        },
      ],
      rules: [
        {
          when: property('04-v2-6-duct', 'flowing', true),
          effects: [{ entity: '04-v2-6-lift', property: 'powered', value: true, otherwise: false }],
        },
      ],
      carry: [{ from: '04-v2-5-door', to: '04-v2-6-duct', properties: { flowing: 'flowing' }, location: false }],
      goals: [at('hero', 8.7, 3, 0.7)],
      hints: ['앞 방에서 이어진 관의 먼지가 이곳까지 흘러요.', '바람이 승강판 아래 풍낭을 채워요.', '승강판에 타서 위층 출구에서 내려 보세요.'],
    },
  ],
};

export const SPATIAL_EARLY_STAGES: CampaignStageDefinition[] = [rain, kitchen, forge].map(createSpatialStage);
