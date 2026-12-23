import { Node } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import type { ComponentType } from 'react';
import { generateNodeId } from './utils';
import {
  normalizeCategoryOptions,
  normalizeStatusBlockOptions,
  resolveStatusBlockAttrs,
  type StatusBlockAttributes,
  type StatusBlockOption,
} from './status-block';

/**
 * A board stacks status blocks and lets each reader filter them by the owner
 * and status values they carry, or by a keyword in their titles.
 *
 * The filters are per reader, not document state: the board only stores an id
 * and a title, and hides blocks in the client. Two people looking at the same
 * board can therefore look through different filters without fighting over the
 * document.
 */
export interface StatusBoardFilters {
  categories: string[];
  statuses: string[];
  /** Free-text match on the block title, same reader-side lifetime. */
  query: string;
}

export interface StatusBoardAttributes {
  id: string;
  title: string;
}

export interface StatusBoardInsertOptions {
  title?: string;
  block?: Partial<StatusBlockAttributes>;
}

export interface StatusBoardOptions {
  HTMLAttributes: Record<string, any>;
  view: ComponentType<ReactNodeViewProps<HTMLElement>> | null;
}

export const EMPTY_STATUS_BOARD_FILTERS: StatusBoardFilters = {
  categories: [],
  statuses: [],
  query: '',
};

const MAX_FILTER_VALUES = 100;
const MAX_QUERY_LENGTH = 120;

const filterIds = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length === MAX_FILTER_VALUES) break;
  }
  return ids;
};

/** Validates a filter set coming from the reader's own storage. */
export function normalizeStatusBoardFilters(
  value: unknown,
): StatusBoardFilters {
  const filters = (value ?? {}) as Partial<StatusBoardFilters>;
  return {
    categories: filterIds(filters.categories),
    statuses: filterIds(filters.statuses),
    query:
      typeof filters.query === 'string'
        ? filters.query.slice(0, MAX_QUERY_LENGTH)
        : '',
  };
}

/** Owner and status options used by the blocks inside a board. */
export function collectStatusBoardOptions(
  board: PMNode | null | undefined,
): { categories: StatusBlockOption[]; statuses: StatusBlockOption[] } {
  const categories = new Map<string, StatusBlockOption>();
  const statuses = new Map<string, StatusBlockOption>();
  board?.forEach((child) => {
    if (child.type.name !== 'statusBlock') return;
    for (const option of normalizeCategoryOptions(child.attrs.categoryOptions)) {
      categories.set(option.id, option);
    }
    for (const option of normalizeStatusBlockOptions(child.attrs.options)) {
      statuses.set(option.id, option);
    }
  });
  return {
    categories: [...categories.values()],
    statuses: [...statuses.values()],
  };
}

/**
 * The filters that still point at an option present in the board. A filter on
 * a deleted option would otherwise hide every block with nothing to show why.
 */
export function activeStatusBoardFilters(
  filters: StatusBoardFilters,
  options: { categories: StatusBlockOption[]; statuses: StatusBlockOption[] },
): StatusBoardFilters {
  // the keyword has no option list behind it, so it always survives
  return {
    ...filters,
    categories: filters.categories.filter((id) =>
      options.categories.some((option) => option.id === id),
    ),
    statuses: filters.statuses.filter((id) =>
      options.statuses.some((option) => option.id === id),
    ),
  };
}

export function hasActiveStatusBoardFilters(
  filters: StatusBoardFilters,
): boolean {
  return (
    filters.categories.length > 0 ||
    filters.statuses.length > 0 ||
    filters.query.trim().length > 0
  );
}

/** Keyword match on the block title, case-insensitive and trimmed. */
export function statusBlockMatchesQuery(
  block: PMNode | null | undefined,
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const title = block?.attrs?.title;
  return typeof title === 'string' && title.toLowerCase().includes(needle);
}

export function statusBlockMatchesFilters(
  block: PMNode | null | undefined,
  filters: StatusBoardFilters,
): boolean {
  if (!block || block.type.name !== 'statusBlock') return true;
  if (
    filters.categories.length &&
    !filters.categories.includes(block.attrs.categoryId)
  ) {
    return false;
  }
  if (
    filters.statuses.length &&
    !filters.statuses.includes(block.attrs.selectedId)
  ) {
    return false;
  }
  return statusBlockMatchesQuery(block, filters.query);
}

export function countVisibleStatusBlocks(
  board: PMNode,
  filters: StatusBoardFilters,
): { visible: number; total: number } {
  const filtering = hasActiveStatusBoardFilters(filters);
  let visible = 0;
  let total = 0;
  board.forEach((child) => {
    if (child.type.name !== 'statusBlock') return;
    total += 1;
    if (!filtering || statusBlockMatchesFilters(child, filters)) visible += 1;
  });
  return { visible, total };
}

function assignMissingBoardIds(editor: { state: any; view: any }) {
  const { tr } = editor.state;
  let changed = false;
  editor.state.doc.descendants((node: PMNode, pos: number) => {
    if (node.type.name !== 'statusBoard' || node.attrs.id) return true;
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, id: generateNodeId() });
    changed = true;
    return false;
  });
  if (changed) editor.view.dispatch(tr.setMeta('addToHistory', false));
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    statusBoard: {
      insertStatusBoard: (options?: StatusBoardInsertOptions) => ReturnType;
    };
  }
}

export const StatusBoard = Node.create<StatusBoardOptions>({
  name: 'statusBoard',
  group: 'block',
  // an empty board is allowed so the last block can be deleted; the node view
  // offers to add one instead
  content: 'statusBlock*',
  defining: true,
  isolating: true,

  addOptions() {
    return {
      HTMLAttributes: {},
      view: null,
    };
  },

  addAttributes() {
    return {
      id: {
        default: '',
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('data-board-id') ?? '',
        renderHTML: (attributes: Partial<StatusBoardAttributes>) => ({
          'data-board-id': attributes.id ?? '',
        }),
      },
      title: {
        default: '',
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('data-board-title') ?? '',
        renderHTML: (attributes: Partial<StatusBoardAttributes>) => ({
          'data-board-title': attributes.title ?? '',
        }),
      },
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
      0,
    ];
  },

  addNodeView() {
    if (!this.options.view) return undefined;
    this.editor.isInitialized = true;
    return ReactNodeViewRenderer(this.options.view);
  },

  addCommands() {
    return {
      insertStatusBoard:
        (options) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { id: generateNodeId(), title: options?.title ?? '' },
            content: [
              {
                type: 'statusBlock',
                attrs: resolveStatusBlockAttrs(options?.block),
                content: [{ type: 'paragraph' }],
              },
            ],
          }),
    };
  },

  // content loaded straight into the editor never passes through a transaction
  onCreate() {
    assignMissingBoardIds(this.editor);
  },
});
