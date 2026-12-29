import { expect } from "vitest";

/** Fails the test, with the reported error, when a step the test depends on did not succeed. */
export function assertOk<T extends { ok: boolean }>(result: T): asserts result is Extract<T, { ok: true }> {
  expect(result).toMatchObject({ ok: true });
}
