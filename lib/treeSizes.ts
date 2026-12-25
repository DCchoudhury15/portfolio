// Measures of the pine that both the page and the code that paints it need.
export const W = 220; // width of the tree strip, in CSS pixels
// Sizes for wide screens, and a smaller tree and owl for phones and tablets (under 1100px), where
// they sit in a narrow strip at the right edge: k scales the whole tree, and owl is the owl's height
// in CSS pixels, from its feet to the top of its head.
export type Size = { k: number; owl: number };
export const WIDE: Size = { k: 1, owl: 136 };
export const SMALL: Size = { k: 0.32, owl: 60 };
export const BAND = 288; // height of each strip of the tree, in CSS pixels; each strip of needles sways on its own
