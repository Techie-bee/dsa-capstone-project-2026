import { newId } from "../domain/ids.js";
import { DomainError } from "../domain/errors.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { signToken } from "../lib/token.js";

const ALLOWED_ROLES = ["attendee", "organizer", "staff"];

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role
  };
}

export function createAuthService(repository) {
  return {
    async signup({ email, password, role = "attendee" } = {}) {
      if (
        typeof email !== "string" ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
      ) {
        throw new DomainError("A valid email is required", "VALIDATION");
      }

      if (typeof password !== "string" || password.length < 8) {
        throw new DomainError(
          "Password must contain at least 8 characters",
          "VALIDATION"
        );
      }

      if (!ALLOWED_ROLES.includes(role)) {
        throw new DomainError("Invalid account role", "VALIDATION");
      }

      const normalizedEmail = email.trim().toLowerCase();

      if (await repository.getUserByEmail(normalizedEmail)) {
        throw new DomainError(
          "Email is already registered",
          "EMAIL_TAKEN"
        );
      }

      const user = {
        id: newId(),
        email: normalizedEmail,
        passwordHash: await hashPassword(password),
        role
      };

      const savedUser = await repository.createUser(user);

      return {
        user: publicUser(savedUser),
        token: signToken(savedUser)
      };
    },

    async login({ email, password } = {}) {
      const invalidCredentials = () => new DomainError(
        "Invalid email or password",
        "INVALID_CREDENTIALS"
      );

      if (typeof email !== "string" || typeof password !== "string") {
        throw invalidCredentials();
      }

      const user = await repository.getUserByEmail(
        email.trim().toLowerCase()
      );

      if (!user || !(await verifyPassword(password, user.passwordHash))) {
        throw invalidCredentials();
      }

      return {
        user: publicUser(user),
        token: signToken(user)
      };
    },

    async getUserById(userId) {
      const user = await repository.getUserById(userId);

      return user ? publicUser(user) : null;
    }
  };
}
