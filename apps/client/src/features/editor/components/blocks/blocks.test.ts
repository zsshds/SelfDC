import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import {
  Calendar,
  Kanban,
  StatusBlock,
  StatusBoard,
  Timeline,
  activeStatusBoardFilters,
  countVisibleStatusBlocks,
  normalizeStatusBoardFilters,
  statusBlockMatchesFilters,
  normalizeCalendarEvents,
  normalizeCalendarMonth,
  normalizeKanbanColumns,
  normalizeStatusBlockOptions,
  normalizeTimelineRows,
  toMonthString,
} from "@docmost/editor-ext";

const options = [
  { id: "open", label: "Open", color: "red" as const },
  { id: "done", label: "Done", color: "green" as const },
];

let editor: Editor;
afterEach(() => editor?.destroy());

const createEditor = (content?: string) =>
  new Editor({
    extensions: [
      StarterKit,
      StatusBlock,
      StatusBoard,
      Kanban,
      Timeline,
      Calendar,
    ],
    content,
  });

describe("status block", () => {
  it("inserts the chosen statuses and selects the first one", () => {
    editor = createEditor();
    editor.commands.insertStatusBlock({ title: "Login", options });

    const [block] = editor.getJSON().content!;
    expect(block).toMatchObject({
      type: "statusBlock",
      attrs: { title: "Login", selectedId: "open", options },
    });
    expect(block.content).toEqual([{ type: "paragraph" }]);
  });

  it("keeps the creator and the category on the block", () => {
    editor = createEditor();
    editor.commands.insertStatusBlock({
      options,
      categoryOptions: [{ id: "art", label: "Art", color: "purple" }],
      categoryId: "art",
      createdById: "user-1",
      createdBy: "Ada",
    });

    expect(editor.getJSON().content![0].attrs).toMatchObject({
      categoryId: "art",
      categoryOptions: [{ id: "art", label: "Art", color: "purple" }],
      createdById: "user-1",
      createdBy: "Ada",
    });
  });

  it("leaves a block unassigned when the category is unknown", () => {
    editor = createEditor();
    editor.commands.insertStatusBlock({ options, categoryId: "nope" });
    expect(editor.getJSON().content![0].attrs!.categoryId).toBe("");
  });

  it("keeps the block's content editable so other blocks can be nested", () => {
    editor = createEditor(
      `<div data-type="statusBlock" data-title="Problem" data-selected-id="open" data-options='${JSON.stringify(
        options,
      )}'><p>Details</p></div>`,
    );

    const tree = editor.getJSON().content!;
    expect(tree[0]).toMatchObject({
      type: "statusBlock",
      attrs: { title: "Problem", selectedId: "open" },
    });
    expect(tree[0].content?.[0]).toMatchObject({
      type: "paragraph",
      content: [{ text: "Details" }],
    });
  });

  it("round-trips the option lists through the rendered html", () => {
    editor = createEditor();
    editor.commands.insertStatusBlock({
      options,
      categoryOptions: [{ id: "art", label: "Art", color: "purple" }],
      categoryId: "art",
      createdBy: "Ada",
    });

    const html = editor.getHTML();
    expect(html).toContain("data-type=\"statusBlock\"");

    const reopened = createEditor(html);
    expect(reopened.getJSON().content![0].attrs).toMatchObject({
      options,
      selectedId: "open",
      categoryId: "art",
      categoryOptions: [{ id: "art", label: "Art", color: "purple" }],
      createdBy: "Ada",
    });
    reopened.destroy();
  });

  it.each([
    { value: undefined, expected: ["Not started", "In progress", "Done"] },
    { value: [], expected: ["Not started", "In progress", "Done"] },
    {
      value: [{ id: "a", label: "  Two   words  ", color: "nope" }],
      expected: ["Two words"],
    },
  ])("normalizes $value into readable options", ({ value, expected }) => {
    expect(
      normalizeStatusBlockOptions(value).map((option) => option.label),
    ).toEqual(expected);
  });

  it("drops duplicated and unbounded options", () => {
    const options = Array.from({ length: 40 }, (_, index) => ({
      id: `id-${index % 25}`,
      label: `Option ${index}`,
      color: "blue" as const,
    }));

    const normalized = normalizeStatusBlockOptions(options);
    expect(normalized.length).toBeLessThanOrEqual(20);
    expect(new Set(normalized.map((option) => option.id)).size).toBe(
      normalized.length,
    );
  });
});

describe("kanban block", () => {
  it("starts with three empty lists and repairs missing ids", () => {
    editor = createEditor();
    editor.commands.insertKanban();
    const board = editor.getJSON().content![0];
    expect(board.type).toBe("kanban");
    expect(board.attrs!.columns).toHaveLength(3);

    const repaired = normalizeKanbanColumns([
      { title: "Ideas", cards: [{ text: "First" }] },
    ]);
    expect(repaired[0].cards[0]).toMatchObject({ text: "First" });
    expect(typeof repaired[0].cards[0].id).toBe("string");
  });

  it("keeps a card that is being cleared and at least one list", () => {
    expect(
      normalizeKanbanColumns([
        { id: "a", title: "A", cards: [{ id: "b", text: "  " }] },
      ]),
    ).toEqual([{ id: "a", title: "A", cards: [{ id: "b", text: "" }] }]);
    expect(normalizeKanbanColumns([])[0].title).toBe("To do");
  });
});

describe("timeline block", () => {
  it("reads rows back and swaps inverted date ranges", () => {
    expect(
      normalizeTimelineRows([
        { id: "a", label: "Ship", start: "2026-03-10", end: "2026-03-01" },
      ]),
    ).toEqual([
      {
        id: "a",
        label: "Ship",
        start: "2026-03-01",
        end: "2026-03-10",
        color: "blue",
      },
    ]);
  });

  it("discards rows without a readable date", () => {
    expect(normalizeTimelineRows([{ id: "a", label: "Ship" }])).toEqual([]);
  });

  it("inserts an empty timeline", () => {
    editor = createEditor();
    editor.commands.insertTimeline();
    expect(editor.getJSON().content![0]).toMatchObject({
      type: "timeline",
      attrs: { rows: [] },
    });
  });
});

describe("calendar block", () => {
  it("starts on the current month", () => {
    editor = createEditor();
    editor.commands.insertCalendar();
    expect(editor.getJSON().content![0]).toMatchObject({
      type: "calendar",
      attrs: { month: toMonthString(new Date()), events: [] },
    });
  });

  it("sorts events by date and keeps one that is being renamed", () => {
    expect(
      normalizeCalendarEvents([
        { id: "b", date: "2026-03-09", label: "Review" },
        { id: "a", date: "2026-03-02", label: "Kickoff" },
        { id: "c", date: "2026-03-05", label: "  " },
      ]).map((event) => event.label),
    ).toEqual(["Kickoff", "", "Review"]);
  });

  it("falls back to the current month when the attribute is unreadable", () => {
    expect(normalizeCalendarMonth("nope")).toBe(toMonthString(new Date()));
  });
});

describe("status board", () => {
  it("inserts a board holding one status block", () => {
    editor = createEditor();
    editor.commands.insertStatusBoard({ title: "Sprint" });

    const [board] = editor.getJSON().content!;
    expect(board).toMatchObject({
      type: "statusBoard",
      attrs: { title: "Sprint", filters: { categories: [], statuses: [] } },
    });
    expect(board.content?.[0]).toMatchObject({ type: "statusBlock" });
  });

  it("normalizes the filters it reads back", () => {
    expect(
      normalizeStatusBoardFilters({
        categories: ["art", " art ", "", 3],
        statuses: null,
      }),
    ).toEqual({ categories: ["art"], statuses: [] });
    expect(normalizeStatusBoardFilters(undefined)).toEqual({
      categories: [],
      statuses: [],
    });
  });

  it("matches blocks by owner and status and ignores filter entries whose option is gone", () => {
    editor = createEditor();
    editor.commands.insertStatusBoard({
      block: {
        options,
        categoryOptions: [{ id: "art", label: "Art", color: "purple" }],
        categoryId: "art",
      },
    });

    const board = () =>
      editor.state.doc.firstChild!;

    expect(countVisibleStatusBlocks(board())).toEqual({ visible: 1, total: 1 });

    const filters = { categories: ["art"], statuses: ["open"] };
    const block = editor.state.doc.firstChild!.firstChild!;
    expect(statusBlockMatchesFilters(block, filters)).toBe(true);
    expect(
      statusBlockMatchesFilters(block, { categories: ["design"], statuses: [] }),
    ).toBe(false);
    expect(
      statusBlockMatchesFilters(block, { categories: [], statuses: ["done"] }),
    ).toBe(false);

    // a filter naming an option the board no longer has is dropped, so it
    // cannot hide every block with nothing to clear
    editor.commands.command(({ tr }) => {
      tr.setNodeMarkup(0, undefined, {
        title: "Sprint",
        filters: { categories: ["deleted"], statuses: ["open"] },
      });
      return true;
    });
    expect(activeStatusBoardFilters(board())).toEqual({
      categories: [],
      statuses: ["open"],
    });
    expect(countVisibleStatusBlocks(board())).toEqual({ visible: 1, total: 1 });
  });
});
