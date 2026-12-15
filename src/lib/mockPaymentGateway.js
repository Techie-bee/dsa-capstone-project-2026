import { randomUUID } from "node:crypto";

export function createMockPaymentGateway() {
  const refunds = new Map();

  return {
    async charge({ paymentToken, amountCents }) {
      if (
        typeof paymentToken !== "string" ||
        !Number.isSafeInteger(amountCents) ||
        amountCents < 0
      ) {
        throw new TypeError("Invalid payment details");
      }

      if (paymentToken === "tok_declined") {
        return { status: "declined" };
      }

      if (paymentToken === "tok_success") {
        return {
          status: "succeeded",
          transactionId: `mock_${randomUUID()}`
        };
      }

      return { status: "declined" };
    },

    async refund({ transactionId, amountCents, idempotencyKey }) {
      if (
        typeof transactionId !== "string" ||
        !transactionId ||
        !Number.isSafeInteger(amountCents) ||
        amountCents < 0 ||
        typeof idempotencyKey !== "string" ||
        !idempotencyKey
      ) {
        throw new TypeError("Invalid refund details");
      }

      if (refunds.has(idempotencyKey)) {
        return refunds.get(idempotencyKey);
      }

      const result = {
        status: "succeeded",
        refundTransactionId: amountCents === 0
          ? null
          : `refund_${randomUUID()}`
      };

      refunds.set(idempotencyKey, result);

      return result;
    }
  };
}
