import { Node } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import type { ComponentType } from 'react';
import { jsonAttribute } from './block-data';
import {
  normalizeCategoryOptions,
  normalizeStatusBlockOptions,
  resolveStatusBlockAttrs,
  type StatusBlockAttributes,
  type StatusBlockOption,
} from './status-block';

/**
 * Status blocks stacked in one board can be filtered by the owner and status
 * values they carry. Hidden blocks stay in the document (they are only hidden
 * for the reader looking through a filter), so a decoration class marks them
 * and the block's own node view collapses itself.
 */
export const STATUS_BOARD_HIDDEN_CLASS = 'dm-status-board__hidden';

export interface StatusBoardFilters {
  categories: string[];
  statuses: string[];
}

export interface StatusBoardAttributes {
  title: string;
  filters: StatusBoardFilters;
}

export interface StatusBoardInsertOptions {
  title?: string;
  filters?: Partial<StatusBoardFilters>;
  block?: Partial<StatusBlockAttributes>;
}

export interface StatusBoardOptions {
  HTMLAttributes: Record<string, any>;
  view: ComponentType<ReactNodeViewProps<HTMLElement>> | null;
}

export const EMPTY_STATUS_BOARD_FILTERS: StatusBoardFilters = {
  categories: [],
  statuses: [],
};

const MAX_FILTER_VALUES = 100;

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

export function normalizeStatusBoardFilters(
  value: unknown,
): StatusBoardFilters {
  const filters = (value ?? {}) as Partial<StatusBoardFilters>;
  return {
    categories: filterIds(filters.categories),
    statuses: filterIds(filters.statuses),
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
 * a deleted option would otherwise hide every block with no way to see why.
 */
export function activeStatusBoardFilters(board: PMNode): StatusBoardFilters {
  const filters = normalizeStatusBoardFilters(board.attrs.filters);
  const { categories, statuses } = collectStatusBoardOptions(board);
  return {
    categories: filters.categories.filter((id) =>
      categories.some((option) => option.id === id),
    ),
    statuses: filters.statuses.filter((id) =>
      statuses.some((option) => option.id === id),
    ),
  };
}

export function statusBlockMatchesFilters(
  block: PMNode,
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
  return true;
}

export function countVisibleStatusBlocks(board: PMNode): {
  visible: number;
  total: number;
} {
  const filters = activeStatusBoardFilters(board);
  const filtering = Boolean(filters.categories.length || filters.statuses.length);
  let visible = 0;
  let total = 0;
  board.forEach((child) => {
    if (child.type.name !== 'statusBlock') return;
    total += 1;
    if (!filtering || statusBlockMatchesFilters(child, filters)) visible += 1;
  });
  return { visible, total };
}

function buildStatusBoardDecorations(doc: PMNode): DecorationSet {
  const decorations: Decoration[] = [];

  doc.descendants((node, pos) => {
    if (node.type.name !== 'statusBoard') return true;

    const filters = activeStatusBoardFilters(node);
    if (!filters.categories.length && !filters.statuses.length) return true;

    node.forEach((child, childOffset) => {
      const childPos = pos + 1 + childOffset;
      if (child.type.name !== 'statusBlock') return;
      if (statusBlockMatchesFilters(child, filters)) return;
      decorations.push(
        Decoration.node(childPos, childPos + child.nodeSize, {
          class: STATUS_BOARD_HIDDEN_CLASS,
        }),
      );
    });
    return true;
  });

  return DecorationSet.create(doc, decorations);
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
      title: {
        default: '',
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('data-board-title') ?? '',
        renderHTML: (attributes: Partial<StatusBoardAttributes>) => ({
          'data-board-title': attributes.title ?? '',
        }),
      },
      filters: jsonAttribute('filters', normalizeStatusBoardFilters),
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
    return ReactNodeViewRenderer(this.options.view, {
      // filtering only changes the decorations of the children
      update: ({ updateProps }) => {
        updateProps();
        return true;
      },
    });
  },

  addCommands() {
    return {
      insertStatusBoard:
        (options) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              title: options?.title ?? '',
              filters: normalizeStatusBoardFilters(options?.filters),
            },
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

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('statusBoardFilters'),
        state: {
          init: (_config, { doc }) => buildStatusBoardDecorations(doc),
          apply: (tr, decorations, _oldState, newState) =>
            tr.docChanged
              ? buildStatusBoardDecorations(newState.doc)
              : decorations.map(tr.mapping, tr.doc),
        },
        props: {
          decorations(state) {
            return this.getState(state);
          },
        },
      }),
    ];
  },
});
