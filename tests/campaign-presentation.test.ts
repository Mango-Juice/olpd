import { describe, expect, it } from "vitest";
import { formatProperty, formatScalar, propertyVisibility } from "../src/campaign/presentation";
import { resolveStage } from "../src/campaign/registry";

const scene = (stageId: 2 | 8, index: number) => resolveStage(stageId)!.segments[index].enter(null);

describe("campaign presentation", () => {
  it("labels every shown initial property and both of its boolean states in Korean", () => {
    for (const id of [2, 3, 4, 5, 6, 7, 8, 9, 10] as const) {
      for (const segment of resolveStage(id)!.segments) {
        const world = segment.enter(null);
        for (const entity of Object.values(world.entities)) for (const [key, value] of Object.entries(entity.properties)) {
          const where = `${segment.id}/${entity.id}/${key}`;
          expect(formatProperty(world, key, value) === null, where).toBe(propertyVisibility(key) !== "shown");
          if (propertyVisibility(key) !== "shown") continue;
          expect(formatProperty(world, key, value)!.label, where).not.toMatch(/[a-z]/i);
          if (typeof value === "boolean") for (const state of [true, false]) expect(formatProperty(world, key, state)!.value, where).not.toMatch(/[a-z]/i);
        }
      }
    }
  });

  it("hides bookkeeping and unknown keys", () => {
    const world = scene(2, 0);
    expect(formatProperty(world, "kind", "crate")).toBeNull();
    expect(formatProperty(world, "unlistedInternalKey", true)).toBeNull();
  });

  it("names related objects, actors and boolean states in Korean", () => {
    const world = scene(2, 0);
    expect(formatProperty(world, "connectedTo", "02-v2-1-box")?.value).toBe("짐상자");
    expect(formatProperty(world, "open", true)).toEqual({ key: "open", label: "열림", value: "열림" });
    expect(formatScalar("keeper", world)).toBe("등지기");
    expect(formatScalar(1.234)).toBe("1.23");
  });
});
