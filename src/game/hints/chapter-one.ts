import type { Observation, Room, RunState } from '../types';
import { latestDiscovery, type DiscoveryHint } from './discovery';

const GAP: DiscoveryHint = { key: 'gap', text: '이 정도 틈이면 뛰어넘을 수 있을 것 같아.' };
const LOW: DiscoveryHint = { key: 'low-clearance', text: '몸을 낮추면 아래로 지나갈 수 있겠어.' };
export function chapterOneContactHint(state: RunState): DiscoveryHint | null {
  if (state.phase !== 'dead' || state.lastEvent?.outcome !== 'death' || state.events.at(-1)?.id !== state.lastEvent.id) return null;
  return latestDiscovery(state.events, event => {
    if (event.outcome !== 'death') return [];
    if (event.observation === 'pit' || event.observation === 'bridge') return [GAP];
    if (event.observation === 'lowCeiling') return [LOW];
    if (event.observation === 'floorSpikes') return [{ key: 'floor-spikes', text: '가시 위쪽은 비어 있네. 바닥에 닿지 않게 건널 수 있을까?' }];
    if (event.observation === 'pitCeilingPath' || event.observation === 'spikesCeilingPath') return [{ key: 'combined-hazards', text: '위아래가 막혔네. 옆길로 우회할 수 있겠어.' }];
    return [];
  });
}

/** Visible first steps for the integrated chapter, including retries at the entrance. */
export function chapterOneLearningHint(state: RunState, room: number): string | null {
  if (state.phase === 'cleared') return null;
  if (room === 0 && state.instructions.length === 0) return '먼저 “앞으로 전진해”라고 적고 Enter를 눌러 보세요. 용사는 그 말을 계속 기억해요.';
  if (room === 0) return '메모는 다음 장면에서도 남아요. 조건이 있는 메모를 전진보다 위에 두면, 위험할 때 먼저 실행해요.';
  if (room === 1) return '끊긴 바닥은 뛰어넘어야 해요. “구덩이가 있으면 뛰어”를 전진보다 위에 두어 보세요. 죽은 뒤 한 줄을 더 쓸 수 있어요.';
  if (room === 2) return '천장이 낮으면 몸을 숙여야 해요. “천장이 낮으면 숙여”처럼 상황과 행동을 함께 적어 보세요.';
  return null;
}

/** Three hints the player opens one by one: look closer, think of the action, see an example line. */
export function chapterOneHints(room: Room, observation: Observation): readonly string[] {
  const first = `“${room.subtitle}” — 먼저 ${observation.label}의 모양과 안전한 길을 살펴보세요.`;
  const example = (line: string) => `“${line}”처럼 상황과 행동을 한 줄로 이어 보세요.`;
  if (observation.sidePath) {
    return [first, '위와 아래가 함께 막혔다면, 오른편 표지판이 가리키는 다른 길을 떠올려 보세요.', example('위험이 함께 보이면 샛길로 가')];
  }
  if (observation.ceilingSpikes) {
    return [first, '머리 위가 낮을 때는 몸의 높이를 줄이는 행동이 필요해요.', example('낮은 천장이 있으면 숙여')];
  }
  if (observation.pit || observation.floorSpikes) {
    return [first, '발밑의 위험을 그대로 지나가기 어렵다면, 그 위를 넘는 행동을 떠올려 보세요.', example(`${observation.label}이 있으면 뛰어`)];
  }
  return [first, '앞을 막는 장애물이 없어도, 이곳에 맞는 지침이 있어야 용사가 움직여요.', example('평평한 길에서는 앞으로 가')];
}
