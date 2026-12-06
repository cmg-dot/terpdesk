export type Layer = "back" | "main" | "badge";

const TRAVEL: Record<Layer, number> = { back: 12, main: 24, badge: 36 };

/**
 * How far (in pixels) a showcase layer travels over the section: from `+n` to `-n`, so the back layer barely moves and the badges move
 * most, which reads as depth. Nothing moves for reduced motion or on a narrow screen (a phone). Pure.
 */
export function parallaxRange(layer: Layer, reduce: boolean, wide: boolean): [number, number] {
  return reduce || !wide ? [0, 0] : [TRAVEL[layer], -TRAVEL[layer]];
}
