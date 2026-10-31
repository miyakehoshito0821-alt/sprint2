// Design tokens agreed on the mock (03 §3). Every colour, radius and spacing in the UI comes from here.
// Two hues: `ink` (deep teal-blue, primary) and `amber` (attention: overdue / carried over).
export const tokens = {
  color: {
    ink: '#1F5A6E',
    inkStrong: '#163F4D',
    inkSoft: '#E3EEF1',
    // #A8610B until task 26: 4.32:1 on canvas failed N-10 (S-08.E-42); #9A590A is 4.5:1 or more on
    // canvas, surface and amberSoft (03 §3, design index §5).
    amber: '#9A590A',
    amberSoft: '#FBEEDB',
    danger: '#B3261E',
    dangerSoft: '#FBE7E5',
    success: '#2E6B3F',
    successSoft: '#E4F1E7',
    text: '#1D2427',
    textMuted: '#5B676C',
    line: '#D9DEDF',
    surface: '#FFFFFD',
    canvas: '#F4F3EF',
  },
  radius: 8,
  font: {
    family: '"Hiragino Sans", "Noto Sans JP", "Yu Gothic UI", "Meiryo", sans-serif',
    base: 15,
  },
  layout: {
    navWidth: 232,
    contentMax: 1180,
    mobileBreakpoint: 'md',
  },
} as const;
