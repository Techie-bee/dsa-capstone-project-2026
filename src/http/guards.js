import { DomainError } from "../domain/errors.js";
import { verifyToken } from "../lib/token.js";

export async function requireUser(request, authService) {
  const authorization = request.headers.authorization;

  if (
    typeof authorization !== "string" ||
    !authorization.startsWith("Bearer ")
  ) {
    throw new DomainError(
      "A valid authentication token is required",
      "UNAUTHENTICATED"
    );
  }

  const token = authorization.slice(7).trim();
  const tokenUser = verifyToken(token);

  if (!tokenUser) {
    throw new DomainError(
      "Authentication token is invalid or expired",
      "UNAUTHENTICATED"
    );
  }

  const user = await authService.getUserById(tokenUser.id);

  if (!user || user.role !== tokenUser.role) {
    throw new DomainError(
      "Authentication token is invalid or expired",
      "UNAUTHENTICATED"
    );
  }

  request.user = user;
  return user;
}

export function requireRole(user, ...allowedRoles) {
  if (!allowedRoles.includes(user.role)) {
    throw new DomainError(
      "You do not have permission to perform this action",
      "FORBIDDEN"
    );
  }

  return user;
}
