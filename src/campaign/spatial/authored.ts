/** Small builders shared by the scene declarations in early.ts, middle.ts and late.ts. */
import { makeEntity } from '../level.js';
import type { Entity } from '../types';
import type { SpatialCondition, SpatialSurface } from './types';

interface Thing extends Partial<Pick<Entity, 'material' | 'movable' | 'weight' | 'reach' | 'parent'>> {
  id: string;
  name: string;
  x: number;
  y?: number;
  z?: number;
  /** What the thing is to the simulation. */
  kind: string;
  /** The word for it that notebook rules and the AI see, when `kind` would say too much or too little. */
  publicKind?: string;
  /** Observable properties that change during play. */
  state?: Entity['properties'];
}

/** An object of a scene. Its region is filled in with the scene's id on entry. */
export function thing({ id, name, x, y = 0, z, kind, publicKind = kind, state, ...physical }: Thing): Entity {
  return makeEntity(id, name, '', x, {
    location: { region: '', x, y, ...(z === undefined ? {} : { z }) },
    publicKind, properties: { kind, ...state }, ...physical,
  });
}
export const floor = (from = 0, to = 10, y = 0): SpatialSurface => ({ from, to, y });

export const property = (entity: string, key: string, value: string | number | boolean): SpatialCondition => ({ kind: 'property', entity, property: key, value });
export const near = (entity: string, target: string, distance = 0.7): SpatialCondition => ({ kind: 'near', entity, target, distance });
export const at = (entity: string, x: number, y = 0, distance = 0.55): SpatialCondition => ({ kind: 'at', entity, x, y, distance });
export const holding = (actor: 'hero' | 'keeper', entity: string): SpatialCondition => ({ kind: 'holding', actor, entity });
export const carrying = (actor: 'hero' | 'keeper', entity: string): SpatialCondition => ({ kind: 'carrying', actor, entity });
export const all = (...conditions: SpatialCondition[]): SpatialCondition => ({ kind: 'all', conditions });
export const any = (...conditions: SpatialCondition[]): SpatialCondition => ({ kind: 'any', conditions });
export const not = (condition: SpatialCondition): SpatialCondition => ({ kind: 'not', condition });
