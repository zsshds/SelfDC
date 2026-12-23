import {
  BLOCK_COLOR_PALETTE,
  DEFAULT_BLOCK_COLOR,
  normalizeBlockColor,
} from "@docmost/editor-ext";

export { BLOCK_COLOR_PALETTE, DEFAULT_BLOCK_COLOR };

export const resolveBlockColor = (color: string | undefined) =>
  normalizeBlockColor(color);

/** Solid colour, for bars, dots and the block accent. */
export const colorVar = (color: string | undefined) => resolveBlockColor(color);

/** Tinted background, mixed against whatever surface sits underneath. */
export const colorSoft = (color: string | undefined) =>
  `color-mix(in srgb, ${resolveBlockColor(color)} 20%, transparent)`;

/**
 * A chip that has to stand out from a tinted surface: mixed against the
 * surface rather than laid on as a translucent wash, so the fill keeps its
 * weight when the block behind it is already the same colour.
 */
export const colorChip = (color: string | undefined) =>
  `color-mix(in srgb, ${resolveBlockColor(color)} 34%, var(--dm-block-surface))`;

/**
 * Readable label colour on top of the tinted background: mixed towards the
 * page text colour so it stays legible in both schemes.
 */
export const colorText = (color: string | undefined) =>
  `color-mix(in srgb, ${resolveBlockColor(color)} 62%, var(--mantine-color-text))`;

/**
 * Whole-surface tint: the block itself carries the colour, mixed against the
 * surface underneath rather than laid on top as a translucent wash, so it
 * keeps its depth in both schemes.
 */
export const colorWash = (color: string | undefined) =>
  `color-mix(in srgb, ${resolveBlockColor(color)} 18%, var(--dm-block-surface))`;

/** Hairline for a tinted surface: clearly the colour, still a hairline. */
export const colorEdge = (color: string | undefined) =>
  `color-mix(in srgb, ${resolveBlockColor(color)} 46%, var(--dm-block-border))`;

/** Separator inside a tinted surface, a step quieter than its edge. */
export const colorRule = (color: string | undefined) =>
  `color-mix(in srgb, ${resolveBlockColor(color)} 26%, var(--dm-block-border))`;

/**
 * Heading on a tinted surface: taken most of the way to the colour, so the
 * title reads as the status rather than as plain page text.
 */
export const colorHeading = (color: string | undefined) =>
  `color-mix(in srgb, ${resolveBlockColor(color)} 80%, var(--mantine-color-text))`;

export const colorRgb = (color: string | undefined) => resolveBlockColor(color);
