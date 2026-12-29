/** Shape checks shared by every boundary that reads saved or received JSON. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Rejects blank strings as well as other types. */
export function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isScalar(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "boolean" || isFiniteNumber(value);
}

/** A safe integer that is zero or greater. */
export function isCount(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isSafeInteger(value) && value >= 0;
}

/** Unlike `Array.prototype.every`, also tests empty slots, which IndexedDB keeps in a damaged array. */
export function isListOf(value: unknown, test: (item: unknown) => boolean): value is unknown[] {
  return Array.isArray(value) && Array.from(value).every(test);
}

export function isOneOf(value: unknown, options: readonly string[]): boolean {
  return options.includes(String(value));
}

/** Deep equality for the JSON values a run serializes to. */
export function sameStoredValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (typeof left !== "object" || left === null || typeof right !== "object" || right === null
    || Array.isArray(left) !== Array.isArray(right)) return false;
  const leftEntries = Object.entries(left);
  return leftEntries.length === Object.keys(right).length
    && leftEntries.every(([key, value]) => Object.hasOwn(right, key)
      && sameStoredValue(value, (right as Record<string, unknown>)[key]));
}
