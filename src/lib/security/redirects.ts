/** Client-safe redirect guard: only same-origin relative paths are honoured. */
export function isSafePath(path: string | null | undefined): boolean {
  if (!path) return false;
  if (!path.startsWith("/")) return false;
  if (path.startsWith("//")) return false;
  if (path.includes("\\")) return false;
  if (/^\/[a-z]+:/i.test(path)) return false;
  return true;
}
