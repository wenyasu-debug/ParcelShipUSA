import assert from "node:assert/strict";
import test from "node:test";
import { businessDaysUntil } from "./easypost.ts";

const thursday = new Date("2026-12-10T20:00:00Z");

test("delivery date counts business days, not the weekend", () => {
  assert.equal(businessDaysUntil("2026-12-11T00:00:00Z", thursday), 1);
  assert.equal(businessDaysUntil("2026-12-14T00:00:00Z", thursday), 2);
  assert.equal(businessDaysUntil("2026-12-14T23:59:00Z", thursday), 2);
  assert.equal(businessDaysUntil("2026-12-15T00:00:00Z", thursday), 3);
  assert.equal(businessDaysUntil(null, thursday), null);
});
