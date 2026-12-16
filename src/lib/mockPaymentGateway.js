import { randomUUID } from "node:crypto";

export function createMockPaymentGateway() {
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

    async refund({ transactionId, amountCents }) {
      if (
        typeof transactionId !== "string" ||
        !transactionId.trim() ||
        !Number.isSafeInteger(amountCents) ||
        amountCents < 0
      ) {
        throw new TypeError("Invalid refund details");
      }

      return {
        status: "succeeded",
        refundId: `mock_refund_${randomUUID()}`,
        originalTransactionId: transactionId,
        amountCents
      };
    }
  };
}
