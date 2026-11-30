// Offline sign-in for New Sangam Diagnostic Centre.
// Credentials live in this browser only; the first run seeds the default
// administrator account (same username/password as the previous Sangam app).
import { CREDENTIALS_STORAGE_KEY, DEFAULT_USER } from '../constants';

const DEFAULTS = {
  username: 'admin',
  password: 'Sangam@2026',
  user: DEFAULT_USER,
};

const read = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(CREDENTIALS_STORAGE_KEY) || 'null');
    if (saved && saved.username && saved.password) return saved;
  } catch {}
  return DEFAULTS;
};

const write = (value) => {
  try {
    localStorage.setItem(CREDENTIALS_STORAGE_KEY, JSON.stringify(value));
  } catch {}
};

export const localAuth = {
  login(identifier, password) {
    const account = read();
    const id = String(identifier || '').trim().toLowerCase();
    const matchesId =
      id === String(account.username).toLowerCase() ||
      id === String(account.user?.email || '').toLowerCase();
    if (!matchesId || String(password) !== account.password) {
      throw new Error('Username or password is incorrect.');
    }
    return { token: 'local-session', user: account.user };
  },
  currentUser() {
    return read().user;
  },
  updateProfile(payload = {}) {
    const account = read();
    const user = {
      ...account.user,
      ...payload,
      laboratory: { ...account.user.laboratory, ...(payload.laboratory || {}) },
    };
    write({ ...account, user });
    return user;
  },
  changePassword(payload = {}) {
    const account = read();
    const current = payload.currentPassword ?? payload.oldPassword;
    if (current !== undefined && String(current) !== account.password) {
      throw new Error('Current password is incorrect.');
    }
    if (!payload.newPassword || String(payload.newPassword).length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }
    write({ ...account, password: String(payload.newPassword) });
    return { success: true };
  },
};
