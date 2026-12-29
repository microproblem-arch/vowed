export const PORTAL_PATH_BY_ROLE = { ADMIN: 'admin', COUPLE: 'couple' } as const;
export type PortalRole = keyof typeof PORTAL_PATH_BY_ROLE;

/** Shown instead of a portal page while the session cannot be verified. */
export const SESSION_CHECK_PATH = 'session-check';
