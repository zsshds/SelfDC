import { Node } from '@tiptap/core';
import { ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import type { ComponentType } from 'react';
import { STATUS_COLORS, type StatusColor } from './status';
import {
  clampBlockText,
  createBlockId,
  isDateString,
  isMonthString,
  jsonAttribute,
  toMonthString,
} from './block-data';

export interface CalendarEvent {
  id: string;
  date: string;
  label: string;
  color: StatusColor;
}

export interface CalendarAttributes {
  month: string;
  events: CalendarEvent[];
}

export interface CalendarOptions {
  HTMLAttributes: Record<string, any>;
  view: ComponentType<ReactNodeViewProps<HTMLElement>> | null;
}

export const MAX_CALENDAR_EVENTS = 500;
export const MAX_CALENDAR_LABEL = 200;

const isColor = (value: unknown): value is StatusColor =>
  typeof value === 'string' &&
  (STATUS_COLORS as readonly string[]).includes(value);

export function normalizeCalendarEvents(value: unknown): CalendarEvent[] {
  if (!Array.isArray(value)) return [];
  const events: CalendarEvent[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const event = raw as Partial<CalendarEvent>;
    if (!isDateString(event.date)) continue;
    // an empty label is kept: clearing the text while typing must not delete
    // the event the author is editing
    const label = clampBlockText(event.label, MAX_CALENDAR_LABEL);
    const id =
      typeof event.id === 'string' && event.id.trim()
        ? event.id.trim()
        : createBlockId();
    if (seen.has(id)) continue;
    seen.add(id);
    events.push({
      id,
      date: event.date,
      label,
      color: isColor(event.color) ? event.color : 'blue',
    });
    if (events.length === MAX_CALENDAR_EVENTS) break;
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

/** Falls back to the current month when the node carries no readable one. */
export function normalizeCalendarMonth(value: unknown): string {
  if (isMonthString(value)) return value;
  return toMonthString(new Date());
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    calendar: {
      insertCalendar: (attributes?: Partial<CalendarAttributes>) => ReturnType;
    };
  }
}

export const Calendar = Node.create<CalendarOptions>({
  name: 'calendar',
  group: 'block',
  atom: true,
  selectable: true,
  isolating: true,

  addOptions() {
    return {
      HTMLAttributes: {},
      view: null,
    };
  },

  addAttributes() {
    return {
      month: {
        default: '',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-month') ?? '',
        renderHTML: (attributes: Partial<CalendarAttributes>) => ({
          'data-month': normalizeCalendarMonth(attributes.month),
        }),
      },
      events: jsonAttribute('events', normalizeCalendarEvents),
    };
  },

  parseHTML() {
    return [{ tag: `div[data-type="${this.name}"]` }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      {
        'data-type': this.name,
        ...this.options.HTMLAttributes,
        ...HTMLAttributes,
      },
    ];
  },

  addNodeView() {
    if (!this.options.view) return undefined;
    this.editor.isInitialized = true;
    return ReactNodeViewRenderer(this.options.view);
  },

  addCommands() {
    return {
      insertCalendar:
        (attributes) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              month: normalizeCalendarMonth(
                attributes?.month ?? toMonthString(new Date()),
              ),
              events: normalizeCalendarEvents(attributes?.events),
            },
          }),
    };
  },
});
