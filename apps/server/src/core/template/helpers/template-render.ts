import type { JSONContent } from '@tiptap/core';
import { validate as isValidUUID } from 'uuid';
import { isAttachmentNode } from '../../../common/helpers/prosemirror/attachment-node-types';

export const TEMPLATE_VARIABLE_NODE = 'templateVariable';
export const TEMPLATE_PLACEHOLDER_NODE = 'templatePlaceholder';

export const MAX_VARIABLE_COUNT = 200;
export const MAX_VARIABLE_VALUE_LENGTH = 5000;

export type VariableValues = Record<string, string>;

/**
 * Values arrive from the fill-in form, so every entry is untrusted: keep string
 * values only, bound the amount of work and the size that lands in the page.
 */
export function normalizeVariableValues(input: unknown): VariableValues {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }

  const values: VariableValues = {};
  let count = 0;

  for (const [key, raw] of Object.entries(input as Record<string, unknown>)) {
    if (count >= MAX_VARIABLE_COUNT) {
      break;
    }
    if (typeof raw !== 'string') {
      continue;
    }
    values[key] = raw.slice(0, MAX_VARIABLE_VALUE_LENGTH);
    count += 1;
  }

  return values;
}

function textNodesFor(markdown: string, marks?: JSONContent['marks']) {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const nodes: JSONContent[] = [];

  lines.forEach((line, index) => {
    if (index > 0) {
      nodes.push({ type: 'hardBreak' });
    }
    if (line) {
      nodes.push({ type: 'text', text: line, ...(marks ? { marks } : {}) });
    }
  });

  return nodes;
}

function isUploadPlaceholder(node: JSONContent): boolean {
  const placeholder = (node.attrs as Record<string, unknown> | undefined)
    ?.placeholder;
  return Boolean(placeholder);
}

function renderNode(
  node: JSONContent,
  values: VariableValues,
): JSONContent[] {
  if (!node || typeof node !== 'object') {
    return [];
  }

  // Author-facing hint; it must never reach a page or an export.
  if (node.type === TEMPLATE_PLACEHOLDER_NODE) {
    return [];
  }

  if (node.type === TEMPLATE_VARIABLE_NODE) {
    const id = (node.attrs as Record<string, unknown> | undefined)?.id;
    const value = typeof id === 'string' ? values[id] : undefined;
    if (!value || !value.trim()) {
      return [];
    }
    return textNodesFor(value, node.marks);
  }

  if (isUploadPlaceholder(node)) {
    return [];
  }

  if (!Array.isArray(node.content)) {
    return [node];
  }

  const content: JSONContent[] = [];
  for (const child of node.content) {
    content.push(...renderNode(child as JSONContent, values));
  }

  return [{ ...node, content }];
}

/**
 * Replaces template variables with the values the user typed in and drops the
 * authoring-only nodes (hints, half-finished uploads).
 */
export function renderTemplateContent(
  content: JSONContent | null | undefined,
  values: VariableValues,
): JSONContent {
  if (!content || typeof content !== 'object') {
    return {
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { textAlign: 'left' } }],
    };
  }

  const [rendered] = renderNode(content, values);
  return (
    rendered ?? {
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { textAlign: 'left' } }],
    }
  );
}

/** Attachment ids referenced by a document, in document order. */
export function collectTemplateAttachmentIds(content: JSONContent): string[] {
  const ids: string[] = [];

  const walk = (node: JSONContent) => {
    if (!node || typeof node !== 'object') {
      return;
    }
    const attachmentId = (node.attrs as Record<string, unknown> | undefined)
      ?.attachmentId;
    if (
      typeof node.type === 'string' &&
      isAttachmentNode(node.type) &&
      typeof attachmentId === 'string' &&
      isValidUUID(attachmentId) &&
      !ids.includes(attachmentId)
    ) {
      ids.push(attachmentId);
    }
    if (Array.isArray(node.content)) {
      node.content.forEach((child) => walk(child as JSONContent));
    }
  };

  walk(content);
  return ids;
}

/** Points the document at the copies that now belong to the page. */
export function remapTemplateAttachmentIds(
  content: JSONContent,
  idMap: Map<string, string>,
): JSONContent {
  const remap = (node: JSONContent): JSONContent => {
    const copy: JSONContent = { ...node };

    if (Array.isArray(node.content)) {
      copy.content = node.content.map((child) =>
        remap(child as JSONContent),
      ) as JSONContent['content'];
    }

    const attachmentId = (node.attrs as Record<string, unknown> | undefined)
      ?.attachmentId;
    if (
      typeof node.type === 'string' &&
      isAttachmentNode(node.type) &&
      typeof attachmentId === 'string'
    ) {
      const replacement = idMap.get(attachmentId);
      if (replacement) {
        copy.attrs = { ...node.attrs, attachmentId: replacement };
      }
    }

    return copy;
  };

  return remap(content);
}
