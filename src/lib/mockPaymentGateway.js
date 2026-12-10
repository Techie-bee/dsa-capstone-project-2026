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

      // Simulate a declined payment.
      if (paymentToken === "tok_declined") {
        return {
          status: "declined"
        };
      }

      // Simulate a successful payment.
      if (paymentToken === "tok_success") {
        return {
          status: "succeeded",
          transactionId: `mock_${randomUUID()}`
        };
      }

      // Reject any unrecognised test token.
      return {
        status: "declined"
      };
    }
  };
}