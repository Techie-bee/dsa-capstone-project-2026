import test from "node:test";
import assert from "node:assert/strict";

import { mergeSort } from "../src/domain/sorting.js";

test("mergeSort sorts numbers in ascending order", () => {
  const numbers = [5, 2, 8, 1, 3];

  const result = mergeSort(numbers, (a, b) => a - b);

  assert.deepEqual(result, [1, 2, 3, 5, 8]);
});

test("mergeSort sorts numbers in descending order", () => {
  const numbers = [5, 2, 8, 1, 3];

  const result = mergeSort(numbers, (a, b) => b - a);

  assert.deepEqual(result, [8, 5, 3, 2, 1]);
});

test("mergeSort preserves the order of equal items", () => {
  const items = [
    { name: "First", score: 10 },
    { name: "Second", score: 5 },
    { name: "Third", score: 10 }
  ];

  const result = mergeSort(
    items,
    (a, b) => a.score - b.score
  );

  assert.deepEqual(
    result.map((item) => item.name),
    ["Second", "First", "Third"]
  );
});

test("mergeSort does not change the original array", () => {
  const numbers = [5, 2, 8, 1, 3];
  const original = [...numbers];

  mergeSort(numbers, (a, b) => a - b);

  assert.deepEqual(numbers, original);
});

test("mergeSort handles an empty array", () => {
  const result = mergeSort([], (a, b) => a - b);

  assert.deepEqual(result, []);
});

test("mergeSort handles an array with one item", () => {
  const result = mergeSort([7], (a, b) => a - b);

  assert.deepEqual(result, [7]);
});