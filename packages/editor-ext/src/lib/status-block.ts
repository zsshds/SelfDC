import { Node } from '@tiptap/core';
import { ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import type { ComponentType } from 'react';
import {
  DEFAULT_BLOCK_COLOR,
  normalizeBlockColor,
} from './block-data';

export interface StatusBlockOption {
  id: string;
  label: string;
  /** A hex value from the block palette. */
  color: string;
}

export interface StatusBlockAttributes {
  title: string;
  /** Status field. */
  options: StatusBlockOption[];
  selectedId: string;
  /** Category (owner) field. An empty categoryId means "unassigned". */
  categoryOptions: StatusBlockOption[];
  categoryId: string;
  createdById: string;
  createdBy: string;
}

export interface StatusBlockOptions {
  HTMLAttributes: Record<string, any>;
  view: ComponentType<ReactNodeViewProps<HTMLElement>> | null;
}

export const MAX_STATUS_BLOCK_OPTIONS = 20;
export const MAX_STATUS_BLOCK_LABEL_LENGTH = 40;

/**
 * Options a fresh block starts with. The slash command passes translated
 * labels, so these are only the fallback for HTML/markdown input that carries
 * no options of its own.
 */
export const DEFAULT_STATUS_BLOCK_OPTIONS: StatusBlockOption[] = [
  { id: 'not-started', label: 'Not started', color: '#9a9a96' },
  { id: 'in-progress', label: 'In progress', color: '#7e96b8' },
  { id: 'done', label: 'Done', color: '#8ca68c' },
];

export const DEFAULT_CATEGORY_OPTIONS: StatusBlockOption[] = [
  { id: 'art', label: 'Art', color: '#a393ae' },
  { id: 'design', label: 'Design', color: '#c3a65c' },
  { id: 'engineering', label: 'Engineering', color: '#7e96b8' },
];

const normalizeLabel = (value: unknown): string =>
  typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_STATUS_BLOCK_LABEL_LENGTH)
    : '';

/**
 * Reads an option list coming from node attributes or HTML. Anything that
 * cannot be read back falls back to the default set so a field never renders
 * without a value to show.
 */
export function normalizeStatusBlockOptions(
  value: unknown,
  fallback: StatusBlockOption[] = DEFAULT_STATUS_BLOCK_OPTIONS,
): StatusBlockOption[] {
  if (!Array.isArray(value)) return fallback;
  const seen = new Set<string>();
  const options: StatusBlockOption[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const option = raw as Partial<StatusBlockOption>;
    const id = typeof option.id === 'string' ? option.id.trim() : '';
    const label = normalizeLabel(option.label);
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    options.push({
      id,
      label,
      color: normalizeBlockColor(option.color),
    });
    if (options.length === MAX_STATUS_BLOCK_OPTIONS) break;
  }
  return options.length ? options : fallback;
}

export function normalizeCategoryOptions(value: unknown): StatusBlockOption[] {
  return normalizeStatusBlockOptions(value, DEFAULT_CATEGORY_OPTIONS);
}

/** Resolves the option a field points at. */
export function getSelectedBlockOption(
  options: StatusBlockOption[],
  selectedId: string,
): StatusBlockOption | null {
  return options.find((option) => option.id === selectedId) ?? null;
}

export function getSelectedStatusOption(attributes: {
  options?: unknown;
  selectedId?: string;
}): StatusBlockOption | null {
  const options = normalizeStatusBlockOptions(attributes?.options);
  return (
    options.find((option) => option.id === attributes?.selectedId) ??
    options[0] ??
    null
  );
}

/**
 * Normalizes the attributes of a new status block: the selected values fall
 * back to the first option and an unknown category leaves the block
 * unassigned.
 */
export function resolveStatusBlockAttrs(
  attributes?: Partial<StatusBlockAttributes>,
): StatusBlockAttributes {
  const options = normalizeStatusBlockOptions(
    attributes?.options ?? DEFAULT_STATUS_BLOCK_OPTIONS,
  );
  const selectedId =
    options.find((option) => option.id === attributes?.selectedId)?.id ??
    options[0].id;

  const categoryOptions = normalizeCategoryOptions(
    attributes?.categoryOptions ?? DEFAULT_CATEGORY_OPTIONS,
  );
  const categoryId =
    categoryOptions.find((option) => option.id === attributes?.categoryId)?.id ??
    '';

  return {
    title: attributes?.title ?? '',
    options,
    selectedId,
    categoryOptions,
    categoryId,
    createdById: attributes?.createdById ?? '',
    createdBy: attributes?.createdBy ?? '',
  };
}

const parseJsonAttribute = <T>(
  element: HTMLElement,
  attribute: string,
  normalize: (value: unknown) => T,
): T => {
  const raw = element.getAttribute(attribute);
  if (!raw) return normalize(undefined);
  try {
    return normalize(JSON.parse(raw));
  } catch {
    return normalize(undefined);
  }
};

const textAttribute = (
  htmlAttribute: string,
  attribute: string,
  fallback = '',
) => ({
  default: fallback,
  parseHTML: (element: HTMLElement) =>
    element.getAttribute(htmlAttribute) ?? '',
  renderHTML: (attributes: Record<string, any>) => ({
    [htmlAttribute]: attributes[attribute] ?? '',
  }),
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    statusBlock: {
      insertStatusBlock: (attributes?: Partial<StatusBlockAttributes>) => ReturnType;
    };
  }
}

export const StatusBlock = Node.create<StatusBlockOptions>({
  name: 'statusBlock',
  group: 'block',
  content: 'block+',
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
      title: textAttribute('data-title', 'title'),
      selectedId: textAttribute('data-selected-id', 'selectedId'),
      options: {
        default: DEFAULT_STATUS_BLOCK_OPTIONS,
        parseHTML: (element: HTMLElement) =>
          parseJsonAttribute(
            element,
            'data-options',
            normalizeStatusBlockOptions,
          ),
        renderHTML: (attributes: Partial<StatusBlockAttributes>) => ({
          'data-options': JSON.stringify(
            normalizeStatusBlockOptions(attributes.options),
          ),
        }),
      },
      categoryId: textAttribute('data-category-id', 'categoryId'),
      categoryOptions: {
        default: DEFAULT_CATEGORY_OPTIONS,
        parseHTML: (element: HTMLElement) =>
          parseJsonAttribute(
            element,
            'data-category-options',
            normalizeCategoryOptions,
          ),
        renderHTML: (attributes: Partial<StatusBlockAttributes>) => ({
          'data-category-options': JSON.stringify(
            normalizeCategoryOptions(attributes.categoryOptions),
          ),
        }),
      },
      createdById: textAttribute('data-created-by-id', 'createdById'),
      createdBy: textAttribute('data-created-by', 'createdBy'),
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
      // a filter change only changes this node's decorations, which the view
      // isn't re-rendered for by default
      update: ({ updateProps }) => {
        updateProps();
        return true;
      },
    });
  },

  addCommands() {
    return {
      insertStatusBlock:
        (attributes) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: resolveStatusBlockAttrs(attributes),
            content: [{ type: 'paragraph' }],
          }),
    };
  },
});
