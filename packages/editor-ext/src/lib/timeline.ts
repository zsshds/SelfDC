import { Node } from '@tiptap/core';
import { ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import type { ComponentType } from 'react';
import { STATUS_COLORS, type StatusColor } from './status';
import {
  clampBlockText,
  createBlockId,
  isDateString,
  jsonAttribute,
} from './block-data';

export interface TimelineRow {
  id: string;
  label: string;
  start: string;
  end: string;
  color: StatusColor;
}

export interface TimelineAttributes {
  rows: TimelineRow[];
}

export interface TimelineOptions {
  HTMLAttributes: Record<string, any>;
  view: ComponentType<ReactNodeViewProps<HTMLElement>> | null;
}

export const MAX_TIMELINE_ROWS = 200;
export const MAX_TIMELINE_LABEL = 200;

const isColor = (value: unknown): value is StatusColor =>
  typeof value === 'string' &&
  (STATUS_COLORS as readonly string[]).includes(value);

export function normalizeTimelineRows(value: unknown): TimelineRow[] {
  if (!Array.isArray(value)) return [];
  const rows: TimelineRow[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Partial<TimelineRow>;
    if (!isDateString(row.start) || !isDateString(row.end)) continue;
    // an inverted range is a typo, not a broken row
    const [start, end] =
      row.start <= row.end ? [row.start, row.end] : [row.end, row.start];
    const id =
      typeof row.id === 'string' && row.id.trim()
        ? row.id.trim()
        : createBlockId();
    if (seen.has(id)) continue;
    seen.add(id);
    rows.push({
      id,
      label: clampBlockText(row.label, MAX_TIMELINE_LABEL),
      start,
      end,
      color: isColor(row.color) ? row.color : 'blue',
    });
    if (rows.length === MAX_TIMELINE_ROWS) break;
  }
  return rows;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    timeline: {
      insertTimeline: (attributes?: Partial<TimelineAttributes>) => ReturnType;
    };
  }
}

export const Timeline = Node.create<TimelineOptions>({
  name: 'timeline',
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
      rows: jsonAttribute('rows', normalizeTimelineRows),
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
      insertTimeline:
        (attributes) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { rows: normalizeTimelineRows(attributes?.rows) },
          }),
    };
  },
});
