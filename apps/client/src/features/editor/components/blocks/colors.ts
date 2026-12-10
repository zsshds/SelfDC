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
 * Readable label colour on top of the tinted background: mixed towards the
 * page text colour so it stays legible in both schemes.
 */
export const colorText = (color: string | undefined) =>
  `color-mix(in srgb, ${resolveBlockColor(color)} 62%, var(--mantine-color-text))`;

export const colorRgb = (color: string | undefined) => resolveBlockColor(color);
