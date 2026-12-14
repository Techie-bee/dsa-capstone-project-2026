import test from "node:test";
import assert from "node:assert/strict";
import { WaitlistQueue } from "../src/domain/waitlistQueue.js";

test("enqueue adds people to the queue", () => {
  const queue = new WaitlistQueue();

  queue.enqueue("Esther");
  queue.enqueue("David");

  assert.equal(queue.size, 2);
});

test("dequeue serves people in FIFO order", () => {
  const queue = new WaitlistQueue();

  queue.enqueue("Esther");
  queue.enqueue("David");
  queue.enqueue("Sarah");

  assert.equal(queue.dequeue(), "Esther");
  assert.equal(queue.dequeue(), "David");
  assert.equal(queue.dequeue(), "Sarah");
});

test("peek returns the first person without removing them", () => {
  const queue = new WaitlistQueue();

  queue.enqueue("Esther");

  assert.equal(queue.peek(), "Esther");
  assert.equal(queue.size, 1);
});

test("dequeue returns undefined when the queue is empty", () => {
  const queue = new WaitlistQueue();

  assert.equal(queue.dequeue(), undefined);
});

test("peek returns undefined when the queue is empty", () => {
  const queue = new WaitlistQueue();

  assert.equal(queue.peek(), undefined);
});

test("queue size decreases when someone is removed", () => {
  const queue = new WaitlistQueue();

  queue.enqueue("Esther");
  queue.enqueue("David");

  queue.dequeue();

  assert.equal(queue.size, 1);
});

test("queue can accept new people after becoming empty", () => {
  const queue = new WaitlistQueue();

  queue.enqueue("Esther");
  queue.dequeue();

  queue.enqueue("David");

  assert.equal(queue.peek(), "David");
  assert.equal(queue.size, 1);
});