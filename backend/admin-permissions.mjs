// Every account retains the existing Staff read access. These permissions grant
// additional operations; never trust permissions supplied by the browser.
export const permissions = Object.freeze([
  'certificates.manage', 'centres.manage', 'memberships.manage', 'programmes.manage',
  'import.run', 'audit.read', 'dashboard.read', 'users.manage',
]);

export function hasPermission(user, permission) {
  return permissions.includes(permission) && (user?.role === 'admin' || user?.permissions?.includes(permission) === true);
}
