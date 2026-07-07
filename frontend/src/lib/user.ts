const KEY = 'cinema.userId';

/** Stable per-browser user identity, generated once and persisted. */
export function getUserId(): string {
  if (typeof window === 'undefined') return 'ssr';
  let id = window.localStorage.getItem(KEY);
  if (!id) {
    id = `user-${crypto.randomUUID().slice(0, 8)}`;
    window.localStorage.setItem(KEY, id);
  }
  return id;
}
