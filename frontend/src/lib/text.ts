// Character limits are counted in Unicode code points (05 §0.1), the same as the backend's len()
// and the database's char_length. String.prototype.length counts UTF-16 units and would differ
// for emoji and other astral characters.
export function codePointLength(text: string): number {
  return [...text].length;
}
