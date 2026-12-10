import assert from "node:assert/strict";
import test from "node:test";
import { placeFromZippopotam, zipPlace } from "./engine.ts";

test("a ZIP payload uses the real city, not the prefix band", () => {
  assert.deepEqual(zipPlace("95014"), { city: "Los Angeles", state: "CA" });
  assert.deepEqual(
    placeFromZippopotam({
      places: [{ "place name": "Cupertino", "state abbreviation": "CA" }],
    }),
    { city: "Cupertino", state: "CA" },
  );
  assert.equal(placeFromZippopotam({}), null);
});
