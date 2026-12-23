import { generateNodeId } from './utils';

export const createBlockId = () => generateNodeId();

/** Trims and hard-caps user text that is stored in node attributes. */
export function clampBlockText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_PATTERN = /^\d{4}-\d{2}$/;

export const isDateString = (value: unknown): value is string =>
  typeof value === 'string' && DATE_PATTERN.test(value);

export const isMonthString = (value: unknown): value is string =>
  typeof value === 'string' && MONTH_PATTERN.test(value);

/** Local-time `YYYY-MM-DD`, never the UTC day. */
export function toDateString(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function toMonthString(date: Date): string {
  return toDateString(date).slice(0, 7);
}

export function parseDateString(value: string): Date | null {
  if (!isDateString(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function addDays(value: string, days: number): string {
  const date = parseDateString(value);
  if (!date) return value;
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

/**
 * Attributes that hold a JSON document (a list of cards, rows, events…) are
 * stored as a JSON string on the rendered element so HTML paste and markdown
 * round-trips keep them, and are validated on the way in.
 */
export function jsonAttribute<T>(
  attribute: string,
  normalize: (value: unknown) => T,
) {
  const htmlAttribute = `data-${attribute.replace(
    /[A-Z]/g,
    (char) => `-${char.toLowerCase()}`,
  )}`;

  return {
    default: normalize(undefined),
    parseHTML: (element: HTMLElement) => {
      const raw = element.getAttribute(htmlAttribute);
      if (!raw) return normalize(undefined);
      try {
        return normalize(JSON.parse(raw));
      } catch {
        return normalize(undefined);
      }
    },
    renderHTML: (attributes: Record<string, any>) => ({
      [htmlAttribute]: JSON.stringify(normalize(attributes[attribute])),
    }),
  };
}

/**
 * The palette the plan blocks draw from. It is a muted, low-saturation set:
 * the colours read as labels on a page rather than as accents competing with
 * the content. Values are stored on the node so a block keeps its colour even
 * if the palette changes.
 */
export const BLOCK_COLOR_PALETTE = [
  { id: 'graphite', hex: '#9a9a96' },
  { id: 'mist', hex: '#8fa3b0' },
  { id: 'sky', hex: '#7e96b8' },
  { id: 'teal', hex: '#7ba6a1' },
  { id: 'sage', hex: '#8ca68c' },
  { id: 'moss', hex: '#6e8b74' },
  { id: 'oat', hex: '#bca98c' },
  { id: 'mustard', hex: '#c3a65c' },
  { id: 'clay', hex: '#c08a73' },
  { id: 'brick', hex: '#b26b60' },
  { id: 'rose', hex: '#c08f96' },
  { id: 'lilac', hex: '#a393ae' },
  { id: 'indigo', hex: '#8891ae' },
] as const;

export const DEFAULT_BLOCK_COLOR = '#9a9a96';

/** Colour names written by earlier builds, kept readable in old documents. */
const LEGACY_BLOCK_COLORS: Record<string, string> = {
  gray: '#9a9a96',
  blue: '#7e96b8',
  green: '#8ca68c',
  yellow: '#c3a65c',
  red: '#b26b60',
  purple: '#a393ae',
};

const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Resolves a stored colour to a hex value: a palette id, a hex value, or one
 * of the names earlier builds wrote. Anything else falls back.
 */
export function normalizeBlockColor(
  value: unknown,
  fallback: string = DEFAULT_BLOCK_COLOR,
): string {
  if (typeof value !== 'string') return fallback;
  const color = value.trim().toLowerCase();
  if (!color) return fallback;
  if (HEX_COLOR_PATTERN.test(color)) return color;
  const named =
    BLOCK_COLOR_PALETTE.find((entry) => entry.id === color) ??
    LEGACY_BLOCK_COLORS[color];
  return named ? (typeof named === 'string' ? named : named.hex) : fallback;
}
