import assert from "node:assert/strict";
import test from "node:test";
import { scoreAt, scoreBounds } from "./chart.ts";

test("chart bounds include deductions and handle empty, zero and single-point histories", () => {
  assert.equal(scoreBounds([]), null);
  for (const data of [
    [[100, 0]],
    [
      [100, -42],
      [200, 153200],
    ],
  ]) {
    const bounds = scoreBounds([{ name: "Example", color: "#148c70", data }]);
    assert.ok(bounds.end > bounds.start);
    assert.ok(bounds.max > bounds.min);
    for (const [, value] of data) assert.ok(value >= bounds.min && value <= bounds.max);
  }
});

test("inspecting a date returns the latest known score including duplicate timestamps", () => {
  const data = [
    [100, 0],
    [100, 42],
    [200, 84],
  ];
  assert.equal(scoreAt(data, 99), undefined);
  assert.deepEqual(scoreAt(data, 100), [100, 42]);
  assert.deepEqual(scoreAt(data, 150), [100, 42]);
  assert.deepEqual(scoreAt(data, 500), [200, 84]);
  assert.equal(scoreAt([], 100), undefined);
});
