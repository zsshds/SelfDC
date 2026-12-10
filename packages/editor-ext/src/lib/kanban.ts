import { Node } from '@tiptap/core';
import { ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import type { ComponentType } from 'react';
import {
  clampBlockText,
  createBlockId,
  jsonAttribute,
} from './block-data';

export interface KanbanCard {
  id: string;
  text: string;
}

export interface KanbanColumn {
  id: string;
  title: string;
  cards: KanbanCard[];
}

export interface KanbanAttributes {
  columns: KanbanColumn[];
}

export interface KanbanOptions {
  HTMLAttributes: Record<string, any>;
  view: ComponentType<ReactNodeViewProps<HTMLElement>> | null;
}

export const MAX_KANBAN_COLUMNS = 12;
export const MAX_KANBAN_CARDS = 300;
export const MAX_KANBAN_COLUMN_TITLE = 80;
export const MAX_KANBAN_CARD_TEXT = 2000;

export const DEFAULT_KANBAN_COLUMNS: KanbanColumn[] = [
  { id: 'todo', title: 'To do', cards: [] },
  { id: 'doing', title: 'In progress', cards: [] },
  { id: 'done', title: 'Done', cards: [] },
];

function normalizeCards(value: unknown): KanbanCard[] {
  if (!Array.isArray(value)) return [];
  const cards: KanbanCard[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const card = raw as Partial<KanbanCard>;
    // an empty card is kept: clearing the text while typing must not delete it
    const text = clampBlockText(card.text, MAX_KANBAN_CARD_TEXT);
    const id =
      typeof card.id === 'string' && card.id.trim()
        ? card.id.trim()
        : createBlockId();
    if (seen.has(id)) continue;
    seen.add(id);
    cards.push({ id, text });
    if (cards.length === MAX_KANBAN_CARDS) break;
  }
  return cards;
}

/**
 * Reads the column list stored on the node. A board always keeps at least one
 * column so the node view has something to render, and card/column ids are
 * repaired when a document arrives without them.
 */
export function normalizeKanbanColumns(value: unknown): KanbanColumn[] {
  if (!Array.isArray(value)) return DEFAULT_KANBAN_COLUMNS;
  const columns: KanbanColumn[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const column = raw as Partial<KanbanColumn>;
    const id =
      typeof column.id === 'string' && column.id.trim()
        ? column.id.trim()
        : createBlockId();
    if (seen.has(id)) continue;
    seen.add(id);
    columns.push({
      id,
      title: clampBlockText(column.title, MAX_KANBAN_COLUMN_TITLE),
      cards: normalizeCards(column.cards),
    });
    if (columns.length === MAX_KANBAN_COLUMNS) break;
  }
  return columns.length ? columns : DEFAULT_KANBAN_COLUMNS;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    kanban: {
      insertKanban: (attributes?: Partial<KanbanAttributes>) => ReturnType;
    };
  }
}

export const Kanban = Node.create<KanbanOptions>({
  name: 'kanban',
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
      columns: jsonAttribute('columns', normalizeKanbanColumns),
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
      insertKanban:
        (attributes) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              columns: normalizeKanbanColumns(
                attributes?.columns ?? DEFAULT_KANBAN_COLUMNS,
              ),
            },
          }),
    };
  },
});
