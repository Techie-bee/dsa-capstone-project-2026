export const ROLE_HOME = {
  attendee: '/events',
  organizer: '/organizer',
  staff: '/staff',
};

const ROLE_PATHS = {
  attendee: ['/events', '/me', '/checkout'],
  organizer: ['/organizer'],
  staff: ['/staff'],
};

export function getRoleRedirect(role, from) {
  const allowedPaths = ROLE_PATHS[role] ?? [];

  const canAccess = allowedPaths.some(
    (base) => from === base || from?.startsWith(`${base}/`)
  );

  return canAccess ? from : (ROLE_HOME[role] ?? '/');
}
