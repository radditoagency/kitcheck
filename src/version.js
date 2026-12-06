/**
 * Compare two version strings such as "3.21" and "3.21.4".
 * Returns a negative number, zero or a positive number. Pre-release
 * suffixes ("-beta1") are ignored.
 */
export function compareVersions(a, b) {
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function isVersion(value) {
  return typeof value === 'string' && /^\d+(\.\d+){0,2}([-+].*)?$/.test(value.trim());
}

function parts(version) {
  return String(version)
    .trim()
    .split(/[-+]/)[0]
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
}
