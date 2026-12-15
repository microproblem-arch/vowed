export const PORTAL_PATH_BY_ROLE = { ADMIN: 'admin', COUPLE: 'couple' } as const;
export type PortalRole = keyof typeof PORTAL_PATH_BY_ROLE;
