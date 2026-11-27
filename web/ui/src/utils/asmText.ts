// Display-only helpers for assembly source text (the real parser lives in C).

/**
 * Splits one GNU as source line into code and `#` comment.
 * `comment` is the text after the first `#` (without `#`, trimmed); null when there is no `#`.
 * `code` is NOT trimmed so the UI can keep indentation.
 * The supported instruction set has no string literals, so the first `#` always opens a comment.
 */
export function splitComment(line: string): { code: string; comment: string | null } {
  const i = line.indexOf('#');
  if (i < 0) return { code: line, comment: null };
  return { code: line.slice(0, i), comment: line.slice(i + 1).trim() };
}
