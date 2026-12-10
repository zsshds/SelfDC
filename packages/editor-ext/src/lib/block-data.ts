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
