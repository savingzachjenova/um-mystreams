const SESSION_VALUE = /^[A-Za-z0-9._-]{20,4000}$/;

/** Pull a UnitedMasters `session` cookie out of a raw value or a cookie header. */
export function parseSession(raw: string): string | null {
  const trimmed = raw.trim().replace(/^["']|["']$/g, "");
  if (!trimmed || /[\r\n;]/.test(trimmed) && !/session\s*=/.test(trimmed)) {
    return null;
  }
  const fromHeader = trimmed.match(/(?:^|[;\s])session=([A-Za-z0-9._-]{20,4000})/);
  const value = fromHeader?.[1] ?? trimmed;
  if (!SESSION_VALUE.test(value)) return null;
  return value;
}
