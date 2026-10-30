import { describe, expect, it } from 'vitest';
import { codePointLength } from './text';

// TC-U-17 (frontend side): the same count as the backend's len() and the database's char_length.
describe('codePointLength', () => {
  it.each([
    ['', 0],
    ['定例', 2],
    ['é', 2], // e + combining acute accent
    ['😀😀😀', 3], // astral characters are one code point each, not two UTF-16 units
    ['👨‍👩‍👧', 5], // a family emoji is 3 people joined by 2 zero-width joiners
  ])('counts %j as %i', (text, expected) => {
    expect(codePointLength(text)).toBe(expected);
  });
});
