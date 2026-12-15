export class WaitlistQueue {
  #head = null;
  #tail = null;
  #size = 0;

  enqueue(value) {
    const newNode = {
      value,
      next: null
    };

    if (this.#tail === null) {
      this.#head = newNode;
      this.#tail = newNode;
    } else {
      this.#tail.next = newNode;
      this.#tail = newNode;
    }

    this.#size++;
  }

  dequeue() {
    if (this.#head === null) {
      return undefined;
    }

    const value = this.#head.value;
    this.#head = this.#head.next;
    this.#size--;

    if (this.#head === null) {
      this.#tail = null;
    }

    return value;
  }

  peek() {
    return this.#head?.value;
  }

  contains(predicate) {
    let current = this.#head;
    while (current !== null) {
      if (predicate(current.value)) return true;
      current = current.next;
    }
    return false;
  }

  get size() {
    return this.#size;
  }
}