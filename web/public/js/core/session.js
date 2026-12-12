// The logged-in user and their permissions (from the RBAC tables).
// Changing the user fires a "tt:session" event so the nav bar can update.
import { get } from './api.js';

let user = null;

export function setUser(u) {
  user = u || null;
  window.dispatchEvent(new CustomEvent('tt:session', { detail: user }));
}

export async function loadUser() {
  try {
    setUser((await get('/me')).user);
  } catch {
    setUser(null);
  }
  return user;
}

export const getUser = () => user;
export const can = (perm) => !!(user && user.permissions.includes(perm));
export const canAny = (perms) => [].concat(perms).some(can);
