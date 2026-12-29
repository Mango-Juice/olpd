import { expect, it } from "vitest";
import { booleanMeanings, propertyLabel, propertyVisibility } from "../src/campaign/presentation";
import { resolveStage } from "../src/campaign/registry";

it("labels every shown initial property and both of its boolean states in Korean", () => {
  for (const id of [2, 3, 4, 5, 6, 7, 8, 9, 10] as const) {
    for (const segment of resolveStage(id)!.segments) {
      for (const entity of Object.values(segment.enter(null).entities)) for (const key of Object.keys(entity.properties)) {
        if (propertyVisibility(key) !== "shown") continue;
        expect([propertyLabel(key), ...booleanMeanings(key)].join(), `${segment.id}/${entity.id}/${key}`).not.toMatch(/[a-z]/i);
      }
    }
  }
  expect([propertyLabel("open"), ...booleanMeanings("open")]).toEqual(["열림", "열림", "닫힘"]);
});

it("keeps bookkeeping hidden and unlisted keys unknown", () => {
  expect(propertyVisibility("kind")).toBe("hidden");
  expect(propertyVisibility("unlistedInternalKey")).toBe("unknown");
});
