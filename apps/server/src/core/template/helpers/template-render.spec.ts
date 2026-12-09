import {
  collectTemplateAttachmentIds,
  normalizeVariableValues,
  remapTemplateAttachmentIds,
  renderTemplateContent,
} from './template-render';

const IMAGE_ID = '0195f9d2-7d3e-7b1a-9c3f-1a2b3c4d5e6f';
const COPY_ID = '0195f9d2-7d3e-7b1a-9c3f-1a2b3c4d5e70';

const document = (content: any[]) => ({ type: 'doc', content });

const variable = (id: string, name: string, fieldType = 'text') => ({
  type: 'templateVariable',
  attrs: { id, name, fieldType, options: [] },
});

describe('renderTemplateContent', () => {
  it('replaces a variable with the text the user typed', () => {
    const rendered = renderTemplateContent(
      document([
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Hello ' },
            variable('var-1', 'Name'),
            { type: 'text', text: '!' },
          ],
        },
      ]),
      { 'var-1': 'Ada' },
    );

    expect(rendered.content[0].content).toEqual([
      { type: 'text', text: 'Hello ' },
      { type: 'text', text: 'Ada' },
      { type: 'text', text: '!' },
    ]);
  });

  it('keeps the marks of the variable it replaces', () => {
    const rendered = renderTemplateContent(
      document([
        {
          type: 'paragraph',
          content: [
            {
              ...variable('var-1', 'Name'),
              marks: [{ type: 'bold' }],
            },
          ],
        },
      ]),
      { 'var-1': 'Ada' },
    );

    expect(rendered.content[0].content).toEqual([
      { type: 'text', text: 'Ada', marks: [{ type: 'bold' }] },
    ]);
  });

  it('turns newlines from a multiline field into hard breaks', () => {
    const rendered = renderTemplateContent(
      document([
        {
          type: 'paragraph',
          content: [variable('var-1', 'Body', 'multiline')],
        },
      ]),
      { 'var-1': 'one\r\ntwo\nthree' },
    );

    expect(rendered.content[0].content).toEqual([
      { type: 'text', text: 'one' },
      { type: 'hardBreak' },
      { type: 'text', text: 'two' },
      { type: 'hardBreak' },
      { type: 'text', text: 'three' },
    ]);
  });

  it('drops variables that were left empty', () => {
    const rendered = renderTemplateContent(
      document([
        {
          type: 'paragraph',
          content: [
            variable('var-1', 'Name'),
            { type: 'text', text: 'after' },
          ],
        },
      ]),
      {},
    );

    expect(rendered.content[0].content).toEqual([
      { type: 'text', text: 'after' },
    ]);
  });

  it('never lets authoring hints reach the page', () => {
    const rendered = renderTemplateContent(
      document([
        {
          type: 'paragraph',
          content: [
            { type: 'templatePlaceholder', attrs: { hint: 'Write a summary' } },
            { type: 'text', text: 'Body' },
          ],
        },
      ]),
      {},
    );

    expect(JSON.stringify(rendered)).not.toContain('templatePlaceholder');
    expect(rendered.content[0].content).toEqual([
      { type: 'text', text: 'Body' },
    ]);
  });

  it('drops half-finished uploads', () => {
    const rendered = renderTemplateContent(
      document([
        { type: 'image', attrs: { placeholder: true, src: 'blob:x' } },
        { type: 'paragraph', content: [{ type: 'text', text: 'kept' }] },
      ]),
      {},
    );

    expect(rendered.content).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'kept' }] },
    ]);
  });

  it('falls back to an empty document when the template has no content', () => {
    const rendered = renderTemplateContent(null, {});

    expect(rendered.type).toBe('doc');
    expect(rendered.content).toHaveLength(1);
  });
});

describe('normalizeVariableValues', () => {
  it('keeps string values and ignores everything else', () => {
    expect(
      normalizeVariableValues({
        a: 'one',
        b: 2,
        c: null,
        d: { nested: true },
      }),
    ).toEqual({ a: 'one' });
  });

  it('rejects non-objects', () => {
    expect(normalizeVariableValues('nope')).toEqual({});
    expect(normalizeVariableValues(['a'])).toEqual({});
    expect(normalizeVariableValues(undefined)).toEqual({});
  });

  it('bounds the value length', () => {
    const value = normalizeVariableValues({ a: 'x'.repeat(10_000) }).a;

    expect(value.length).toBe(5000);
  });
});

describe('attachment handling', () => {
  const doc = document([
    { type: 'image', attrs: { attachmentId: IMAGE_ID } },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'link to ' },
        {
          type: 'link',
          attrs: { href: 'https://example.com' },
          content: [{ type: 'text', text: 'a site' }],
        },
      ],
    },
  ]);

  it('collects the attachments the document owns', () => {
    expect(collectTemplateAttachmentIds(doc)).toEqual([IMAGE_ID]);
  });

  it('remaps attachment ids to the copies that belong to the page', () => {
    const remapped = remapTemplateAttachmentIds(
      doc,
      new Map([[IMAGE_ID, COPY_ID]]),
    );

    expect(remapped.content[0].attrs.attachmentId).toBe(COPY_ID);
    // untouched siblings survive
    expect(remapped.content[1].content[0].text).toBe('link to ');
  });

  it('leaves ids without a copy alone', () => {
    const remapped = remapTemplateAttachmentIds(doc, new Map());

    expect(remapped.content[0].attrs.attachmentId).toBe(IMAGE_ID);
  });
});
