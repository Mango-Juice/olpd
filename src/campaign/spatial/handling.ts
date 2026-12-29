/** Actions that need a hand on the target: take, place, push, open, climb, board and so on. */
import type { ActionResult } from '../program';
import type { Entity } from '../types';
import { finish, HELD_TOO_FAR, result, stoppedBy, type Attempt } from './attempt.js';
import { actorRadius, bodyDepth, bodyLeft, bodyOf, isActive, isCarried, supportingFloor } from './collision.js';
import { depthOf, EPS } from './conditions.js';
import { applyRules } from './mechanisms.js';
import { heldReachHit, motion, motionInPlace, SAMPLE, setActor, strideToward, sweptWalk, WALK_STEP } from './movement.js';
import { jumpOnto } from './travel.js';
import type { SpatialInteraction, SpatialMotion } from './types';

type Place = { x: number; y: number; z?: number };
type EntryOf<Kind extends SpatialInteraction['kind']> = Extract<SpatialInteraction, { kind: Kind }>;
/**
 * An attempt whose actor is within reach of the target. `trace` replays the actor standing there;
 * `start` is where the actor stood before the last stride that brought it into reach.
 */
type Contact = Attempt & { trace: SpatialMotion; start: Place };

/** Height difference a hand can bridge. */
const HAND_HEIGHT = 1.3;
const CARRY_LIMIT = 2;

function blocked({ world, trace }: Contact, reason: string, issue?: SpatialMotion['issue']): ActionResult {
  return result(world, 'blocked', reason, issue ? { ...trace, issue } : trace);
}

/** Brings the actor one stride closer. Returns null once the entity is within reach. */
function approach({ world, scene, actor }: Attempt, entity: Entity): ActionResult | null {
  if (entity.parent === actor.id) return null;
  if (actor.holding === entity.id) {
    return heldReachHit(world, scene, actor, actor.location.x, actor.location.y, depthOf(actor.location))
      ? result(world, 'blocked', '잡고 있는 대상에서 손이 닿지 않아요.', { ...motionInPlace(actor, 'interact', entity.id), issue: 'out-of-reach' })
      : null;
  }
  if (entity.location.region !== actor.location.region) return result(world, 'blocked', '다른 방의 대상과 접촉할 경로가 없어요.');

  const body = bodyOf(scene, entity.id);
  const touchDistance = Math.max(0.48, body ? body.width / 2 + actorRadius(actor) + 0.03 : 0.48);
  const dx = entity.location.x - actor.location.x, dz = depthOf(entity.location) - depthOf(actor.location);
  const distance = Math.hypot(dx, dz);
  const isWithinHandHeight = () => Math.abs(entity.location.y - actor.location.y) <= HAND_HEIGHT;
  if (distance <= Math.max(touchDistance, entity.reach * 0.6) && isWithinHandHeight()) return null;

  const fraction = Math.min(1, Math.max(0, (distance - touchDistance) / distance));
  const goalX = actor.location.x + dx * fraction, goalZ = depthOf(actor.location) + dz * fraction;
  const step = strideToward(actor, goalX, goalZ);
  const walk = sweptWalk(world, scene, actor, step.x, step.z);
  const trace = motion(actor, 'interact', walk.points, entity.id, walk.hit);
  if (walk.hit) return stoppedBy(world, walk.hit, trace);
  if (Math.hypot(actor.location.x - goalX, depthOf(actor.location) - goalZ) > EPS) return result(world, 'progress', `${entity.name} 쪽으로 다가갔어요.`, trace);
  return isWithinHandHeight() ? null : result(world, 'blocked', '높이가 달라 손이 닿지 않아요.', { ...trace, issue: 'out-of-reach' });
}

/** Handles every action that needs a hand on the target. */
export function handleTarget(attempt: Attempt): ActionResult {
  const { world, scene, actor, target, action } = attempt;
  const start = actor.location;
  const carried = actor.carrying.includes(target.id);
  if (carried && action.verb === 'place' && action.destination) {
    const destination = world.entities[action.destination];
    if (!destination) return result(world, 'clarification', '지정한 자리를 찾을 수 없어요.');
    const approaching = approach(attempt, destination);
    if (approaching) return approaching;
  }
  if (!carried && action.verb !== 'release') {
    const approaching = approach(attempt, target);
    if (approaching) return approaching;
  }
  const contact = { ...attempt, start, trace: motionInPlace(actor, 'interact', target.id) };
  const entry = scene.interactions?.find((item) => item.entity === target.id);
  switch (action.verb) {
    case 'take': return take(contact, entry);
    case 'release': return release(contact, entry);
    case 'hold': return hold(contact, entry);
    case 'climb': {
      const body = scene.bodies.find((item) => item.entity === target.id && item.support);
      if (body) return jumpOnto(attempt, body, false, contact.trace);
    }
  }
  return (entry && operate(contact, entry)) ?? blocked(contact, '이 대상에 연결된 공간 조작 규칙이 없어요.');
}

/** Returns null when the object has no answer to the verb. */
function operate(contact: Contact, entry: SpatialInteraction): ActionResult | null {
  switch (entry.kind) {
    case 'movable': return operateMovable(contact, entry);
    case 'control': return operateControl(contact, entry);
    case 'door': return operateDoor(contact, entry);
    case 'handle': return operateHandle(contact);
    case 'ladder': return contact.action.verb === 'climb' ? climbLadder(contact, entry) : null;
    case 'transport': return operateTransport(contact);
    case 'gravity': return operateGravity(contact, entry);
  }
}

function lacksPartner({ world, actor, target }: Attempt, entry?: SpatialInteraction): boolean {
  return entry?.kind === 'movable' && !!entry.joint
    && (actor.holding !== target.id || !Object.values(world.actors).some((other) => other.id !== actor.id && other.holding === target.id));
}

/** Worn equipment such as the letter takes no hand. */
function itemsInHand({ world, actor }: Attempt): string[] {
  return actor.carrying.filter((id) => world.entities[id]?.properties.equipment !== true);
}

function take(contact: Contact, entry?: SpatialInteraction): ActionResult {
  const { actor, target, trace } = contact;
  if (lacksPartner(contact, entry)) return blocked(contact, '두 주체가 물건 양쪽에 함께 있어야 해요.', 'needs-partner');
  if (!target.movable || isCarried(target)) return blocked(contact, '지금 이 물건을 들 수 없어요.');
  if (itemsInHand(contact).length >= CARRY_LIMIT) return blocked(contact, '손과 물건 고리가 가득 찼어요.');
  target.parent = actor.id;
  actor.carrying.push(target.id);
  target.location = { ...actor.location };
  return finish(contact, `${target.name}을(를) 챙겼어요.`, trace);
}

function release(contact: Contact, entry?: SpatialInteraction): ActionResult {
  const { world, actor, target, trace } = contact;
  if (actor.holding === target.id) {
    actor.holding = null;
    letGo(target, entry);
    return finish(contact, `${target.name}을(를) 놓았어요.`, trace);
  }
  if (actor.carrying.includes(target.id)) {
    actor.carrying = actor.carrying.filter((id) => id !== target.id);
    target.parent = null;
    target.location = { ...actor.location };
    return finish(contact, `${target.name}을(를) 내려놓았어요.`, trace);
  }
  return result(world, 'clarification', '현재 잡거나 운반하는 대상이 아니에요.');
}

/** A sprung door falls shut without a hand on it unless its latch is on. */
export function letGo(entity: Entity, entry?: SpatialInteraction): void {
  entity.properties.held = false;
  delete entity.properties.heldBy;
  if (entry?.kind === 'door' && entry.spring && entity.properties.latched !== true) entity.properties.open = false;
}

function grab({ actor, target }: Contact): void {
  actor.holding = target.id;
  target.properties.held = true;
  target.properties.heldBy = actor.id;
}

function hold(contact: Contact, entry?: SpatialInteraction): ActionResult {
  const { actor, target, trace } = contact;
  const holdable = entry?.kind === 'handle' || (entry?.kind === 'door' && entry.spring) || (entry?.kind === 'movable' && entry.joint);
  if (!holdable || (actor.holding && actor.holding !== target.id)) return blocked(contact, '이 손잡이를 유지할 수 없어요.');
  grab(contact);
  if (entry.kind === 'door') target.properties.open = true;
  return finish(contact, `${target.name}을(를) 잡았어요.`, trace);
}

function operateMovable(contact: Contact, entry: EntryOf<'movable'>): ActionResult | null {
  const { world, target, action } = contact;
  if (action.verb !== 'place' && action.verb !== 'push' && action.verb !== 'pull') return null;
  if (!target.movable) return blocked(contact, '움직일 수 있는 배치 경로가 없어요.');
  if (lacksPartner(contact, entry)) return blocked(contact, '두 주체가 물건 양쪽에 함께 있어야 해요.', 'needs-partner');
  const slot = action.destination ? entry.placements?.[action.destination] : entry.pushTo;
  if (!slot) return result(world, 'clarification', '이 물건을 둘 수 있는 장소를 지정해 주세요.');
  if (action.verb === 'place') return place(contact, entry, slot);
  if (target.parent) return blocked(contact, '들려 있는 물건은 밀거나 당길 수 없어요.');
  return shove(contact, slot, action.verb === 'push' ? '밀어' : '당겨');
}

function place(contact: Contact, entry: EntryOf<'movable'>, slot: Place): ActionResult {
  const { world, scene, actor, target, action, trace } = contact;
  const slotZ = depthOf(slot);
  if (!actor.carrying.includes(target.id) && !entry.joint) return result(world, 'clarification', '먼저 물건을 들어야 해요.');
  const jointWidth = entry.joint ? bodyOf(scene, target.id)?.width ?? 0 : 0;
  if (Math.hypot(slot.x - actor.location.x, slot.y - actor.location.y, slotZ - depthOf(actor.location)) > 1.1 + jointWidth / 2) {
    return blocked(contact, '지정된 자리에 손이 닿지 않아요.');
  }
  const ends = jointWidth > 0 ? [slot.x - jointWidth / 2 + 0.05, slot.x + jointWidth / 2 - 0.05] : [];
  if (ends.some((x) => supportingFloor(world, scene, x, slotZ, slot.y + 0.15, 0.35) === null)) {
    return blocked(contact, '긴 물건의 양 끝이 받침에 닿지 않아요.');
  }
  if (!action.destination && supportingFloor(world, scene, slot.x, slotZ, slot.y + 0.1, 0.2) === null) {
    return blocked(contact, '지정된 자리에 받침이 없어요.');
  }
  target.parent = action.destination ?? null;
  target.location = { ...target.location, ...slot };
  // Either partner may set down what the other one carries.
  for (const partner of Object.values(world.actors)) {
    partner.carrying = partner.carrying.filter((id) => id !== target.id);
    if (entry.joint && partner.holding === target.id) partner.holding = null;
  }
  return finish(contact, `${target.name}을(를) 놓았어요.`, trace);
}

/** Slides the object along the floor. Returns its final height, or the result that stops it. */
function slideObject({ world, scene, target }: Attempt, dx: number, dz: number): number | ActionResult {
  const body = bodyOf(scene, target.id);
  const width = body?.width ?? 0.5, height = body?.height ?? 0.5, depth = bodyDepth(body);
  const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / SAMPLE));
  let y = target.location.y;
  for (let i = 1; i <= count; i++) {
    const x = target.location.x + dx * i / count, z = depthOf(target.location) + dz * i / count;
    const floorAt = (atX: number, atZ: number) => supportingFloor(world, scene, atX, atZ, y, 0.2, target.id);
    y = floorAt(x, z) ?? y;
    const restsX = body?.support ? [x - width / 2 + 0.03, x, x + width / 2 - 0.03] : [x];
    const restsZ = [z - depth / 2 + 0.03, z, z + depth / 2 - 0.03];
    if (!restsX.some((restX) => restsZ.some((restZ) => floorAt(restX, restZ) !== null))) {
      return result(world, 'blocked', '물건 아래에 이어진 바닥이 없어요.');
    }
    for (const obstacle of scene.bodies) {
      const item = world.entities[obstacle.entity];
      if (!item || item.parent || item.id === target.id || !isActive(world, obstacle)) continue;
      const left = bodyLeft(item, obstacle);
      if (Math.abs(z - depthOf(item.location)) < (depth + bodyDepth(obstacle)) / 2 - EPS
        && x + width / 2 > left + EPS && x - width / 2 < left + obstacle.width - EPS
        && y < item.location.y + obstacle.height - EPS && y + height > item.location.y + EPS) {
        return result(world, obstacle.kind === 'solid' ? 'blocked' : 'failure', `${target.name}이(가) ${obstacle.kind}에 닿았어요.`);
      }
    }
  }
  return y;
}

/** Moves the object one step toward its slot while the actor follows on the original lane. */
function shove(contact: Contact, slot: Place, manner: string): ActionResult {
  const { world, scene, actor, target } = contact;
  const toSlotX = slot.x - target.location.x, toSlotZ = depthOf(slot) - depthOf(target.location);
  const distance = Math.hypot(toSlotX, toSlotZ);
  if (distance <= EPS) return finish(contact, `${target.name}이(가) 제자리에 있어요.`);
  // A sideways shove can slide the object into a nearby depth slot while the
  // actor braces on the original lane; forward hauling follows the actor stride.
  const fraction = Math.min(1, (Math.abs(toSlotZ) > Math.abs(toSlotX) ? 1.6 : WALK_STEP) / distance);
  const dx = toSlotX * fraction, dz = toSlotZ * fraction;
  const y = slideObject(contact, dx, dz);
  if (typeof y !== 'number') return y;
  target.parent = null;
  target.location = { ...target.location, x: target.location.x + dx, y, z: depthOf(target.location) + dz };

  const walk = sweptWalk(world, scene, actor, actor.location.x + dx, depthOf(actor.location), target.id);
  if (walk.hit) {
    const body = bodyOf(scene, target.id);
    const lastSupported = walk.points.at(-2);
    const canBrace = walk.hit.kind === 'fall' && body?.support && lastSupported
      && Math.hypot(lastSupported.x - target.location.x, depthOf(lastSupported) - depthOf(target.location)) <= body.width / 2 + actorRadius(actor) + 0.2;
    if (!canBrace) return stoppedBy(world, walk.hit, motion(actor, 'interact', walk.points, target.id, walk.hit));
    setActor(world, actor, lastSupported.x, lastSupported.y, lastSupported.z);
    walk.points.pop();
  }
  applyRules(world, scene);
  const arrived = Math.hypot(slot.x - target.location.x, depthOf(slot) - depthOf(target.location)) <= EPS;
  if (arrived && Math.abs(slot.y - target.location.y) > 0.25) return result(world, 'blocked', '지정한 높이에 이어지는 받침이 없어요.');
  return result(world, arrived ? 'done' : 'progress', `${target.name}을(를) ${manner} 옮겼어요.`, motion(actor, 'interact', walk.points, target.id));
}

function operateControl(contact: Contact, entry: EntryOf<'control'>): ActionResult | null {
  const { target, action, trace } = contact;
  if (!['turn', 'push', 'pull', 'open', 'close'].includes(action.verb)) return null;
  const toggled = target.properties[entry.property] === entry.value && entry.offValue !== undefined ? entry.offValue : entry.value;
  target.properties[entry.property] = (action.destination && entry.destinations?.[action.destination]) ?? toggled;
  return finish(contact, `${target.name}을(를) 조작했어요.`, trace);
}

function operateDoor(contact: Contact, entry: EntryOf<'door'>): ActionResult | null {
  const { actor, target, action, trace } = contact;
  switch (action.verb) {
    case 'open': return openDoor(contact, entry);
    case 'close':
      target.properties.open = false;
      target.properties.latched = false;
      if (actor.holding === target.id) actor.holding = null;
      return finish(contact, `${target.name}을(를) 닫았어요.`, trace);
    case 'turn':
      if (!entry.spring) return null;
      if (!target.properties.open || actor.holding !== target.id) return blocked(contact, '문을 잡아 연 채 잠금쇠를 돌려야 해요.');
      target.properties.latched = true;
      return finish(contact, `${target.name}의 잠금쇠를 걸었어요.`, trace);
    default: return null;
  }
}

function openDoor(contact: Contact, entry: EntryOf<'door'>): ActionResult {
  const { world, actor, target, trace } = contact;
  const key = entry.key ? world.entities[entry.key] : undefined;
  if (entry.key && actor.carrying.includes(entry.key)) {
    if (key) {
      actor.carrying = actor.carrying.filter((id) => id !== key.id);
      key.parent = target.id;
      key.location = { ...target.location };
    }
  } else if (entry.key && key?.parent !== target.id) return blocked(contact, '문에 맞는 열쇠가 필요해요.');
  target.properties.open = true;
  if (entry.spring) grab(contact);
  return finish(contact, `${target.name}을(를) 열었어요.`, trace);
}

function operateHandle(contact: Contact): ActionResult | null {
  const { target, action, trace } = contact;
  if (!['open', 'close', 'turn', 'pull', 'push'].includes(action.verb)) return null;
  target.properties.open = action.verb !== 'close' && !target.properties.open;
  return finish(contact, `${target.name}을(를) 조작했어요.`, trace);
}

/** A ladder is an authored vertical connector; horizontal reach remains bounded. */
function climbLadder(contact: Contact, entry: EntryOf<'ladder'>): ActionResult {
  const { world, scene, actor, target, start } = contact;
  if (entry.freeHands && (actor.holding || itemsInHand(contact).length)) return blocked(contact, '손을 비워야 오를 수 있어요.');
  const top = world.entities[entry.destination]?.location;
  if (!top) return blocked(contact, '사다리가 닿는 곳이 없어요.');
  if (Math.abs(top.x - actor.location.x) > 1.1) return blocked(contact, '사다리 끝이 손이 닿는 곳에 없어요.');
  if (heldReachHit(world, scene, actor, top.x, top.y, depthOf(top))) return blocked(contact, HELD_TOO_FAR, 'out-of-reach');
  setActor(world, actor, top.x, top.y, depthOf(top));
  return finish(contact, '사다리를 올라갔어요.', motion(actor, 'interact', [{ x: start.x, y: start.y, t: 0 }, { x: top.x, y: top.y, t: 1 }], target.id));
}

function operateTransport(contact: Contact): ActionResult | null {
  const { world, scene, actor, target, action, trace } = contact;
  if (action.verb === 'dismount') {
    actor.riding = null;
    return finish(contact, '발판에서 내렸어요.', trace);
  }
  if (action.verb !== 'board') return null;
  const { x } = target.location, y = target.location.y + (bodyOf(scene, target.id)?.height ?? 0), z = depthOf(target.location);
  if (heldReachHit(world, scene, actor, x, y, z)) return blocked(contact, HELD_TOO_FAR, 'out-of-reach');
  actor.riding = target.id;
  setActor(world, actor, x, y, z);
  return finish(contact, '발판에 탔어요.', trace);
}

function operateGravity(contact: Contact, entry: EntryOf<'gravity'>): ActionResult | null {
  const { target, action, trace } = contact;
  if (!['turn', 'push', 'pull'].includes(action.verb)) return null;
  target.properties.gravity = entry.gravity;
  target.location = { ...target.location, y: entry.destinationY };
  return finish(contact, `${target.name}의 중력 방향을 바꿨어요.`, trace);
}
