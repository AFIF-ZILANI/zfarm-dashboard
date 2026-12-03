/** A pack's QR code is its id, a uuid -- the same thing the phone reads off the label. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** What was pasted, as a pack code: trimmed, stray quotes dropped, lower-cased. Null when it isn't one. */
export function parsePackCode(raw: string): string | null {
  const code = raw.trim().replace(/^["']|["']$/g, "").toLowerCase();
  return UUID.test(code) ? code : null;
}
