import type { StatusColor } from "@docmost/editor-ext";

export const BLOCK_COLORS: StatusColor[] = [
  "gray",
  "blue",
  "green",
  "yellow",
  "red",
  "purple",
];

const mantineName = (color: StatusColor) =>
  color === "purple" ? "violet" : color;

export const colorVar = (color: StatusColor) =>
  `var(--mantine-color-${mantineName(color)}-4)`;

export const colorLightVar = (color: StatusColor) =>
  `var(--mantine-color-${mantineName(color)}-light)`;

export const colorTextVar = (color: StatusColor) =>
  `var(--mantine-color-${mantineName(color)}-light-color)`;
