export function createClock(initialTime = new Date()) {
  let currentTime = new Date(initialTime);

  return {
    now() {
      return new Date(currentTime);
    },
    set(value) {
      const next = new Date(value);

      if (Number.isNaN(next.getTime())) {
        throw new TypeError("Invalid clock time");
      }

      currentTime = next;
    }
  };
}

export const systemClock = Object.freeze({
  now: () => new Date()
});
