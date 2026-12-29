import { booleanMeanings, propertyLabel, propertyVisibility } from "../src/campaign/presentation.js";
import type { Scalar, WorldState } from "../src/campaign/types.js";

/** What the provider may know: the scene as the player sees it, never hidden properties. */
export function deepSeekPublicWorld(world: WorldState) {
  const latestFacts = new Map<string, { entity: string; property: string; value: Scalar }>();
  for (const fact of world.facts) {
    if (fact.attempt !== world.attempt || propertyVisibility(fact.property) !== "shown") continue;
    latestFacts.set(`${fact.entity}\u0000${fact.property}`, { entity: fact.entity, property: fact.property, value: fact.value });
  }
  const compare = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;
  const facts = [...latestFacts.values()].sort((left, right) => compare(left.entity, right.entity) || compare(left.property, right.property));
  const propertyKeys = new Set<string>();
  const entities = world.visible.map((id) => {
    const entity = world.entities[id];
    const publicProperties = Object.fromEntries(Object.entries(entity.properties).filter(([key]) => propertyVisibility(key) === "shown"));
    Object.keys(publicProperties).forEach((key) => propertyKeys.add(key));
    return {
      id, name: entity.name,
      ...(entity.publicKind ? { publicKind: entity.publicKind } : {}),
      ...(entity.description === entity.name ? {} : { description: entity.description }),
      material: entity.material, movable: entity.movable,
      location: entity.location,
      ...(entity.parent === null ? {} : { parent: entity.parent }),
      ...(Object.keys(publicProperties).length === 0 ? {} : { properties: publicProperties }),
    };
  });
  for (const fact of facts) propertyKeys.add(fact.property);
  const propertySchema = Object.fromEntries([...propertyKeys].sort().map((key) => {
    const sample = entities.flatMap((entity) => Object.entries(entity.properties ?? {})).find(([property]) => property === key)?.[1]
      ?? facts.find((fact) => fact.property === key)?.value;
    const [whenTrue, whenFalse] = booleanMeanings(key);
    return [key, {
      label: propertyLabel(key),
      ...(typeof sample === "boolean" ? { booleanMeanings: { true: whenTrue, false: whenFalse } } : {}),
    }];
  }));
  const actors = Object.values(world.actors).map((actor) => ({
    id: actor.id, name: actor.id === "hero" ? "용사" : "등지기", location: actor.location,
    ...(actor.holding === null ? {} : { holding: actor.holding }),
    ...(actor.carrying.length === 0 ? {} : { carrying: actor.carrying }),
    ...(actor.riding === null ? {} : { riding: actor.riding }),
    ...(actor.capabilities.length === 0 ? {} : { capabilities: actor.capabilities }),
  }));
  return {
    stageId: world.stageId, segmentId: world.segmentId, actors, entities, visible: world.visible,
    ...(Object.keys(propertySchema).length === 0 ? {} : { propertySchema }),
    ...(facts.length === 0 ? {} : { facts }),
  };
}
