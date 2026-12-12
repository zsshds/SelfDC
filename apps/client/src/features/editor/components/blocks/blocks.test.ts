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
  collectStatusBoardOptions,
  countVisibleStatusBlocks,
  hasActiveStatusBoardFilters,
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
  { id: "open", label: "Open", color: "#b26b60" },
  { id: "done", label: "Done", color: "#8ca68c" },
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
      categoryOptions: [{ id: "art", label: "Art", color: "#a393ae" }],
      categoryId: "art",
      createdById: "user-1",
      createdBy: "Ada",
    });

    expect(editor.getJSON().content![0].attrs).toMatchObject({
      categoryId: "art",
      categoryOptions: [{ id: "art", label: "Art", color: "#a393ae" }],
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
      categoryOptions: [{ id: "art", label: "Art", color: "#a393ae" }],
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
      categoryOptions: [{ id: "art", label: "Art", color: "#a393ae" }],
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
        color: "#7e96b8",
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
    expect(board).toMatchObject({ type: "statusBoard", attrs: { title: "Sprint" } });
    expect(board.attrs!.id).toBeTruthy();
    expect(board.content?.[0]).toMatchObject({ type: "statusBlock" });
  });

  it("normalizes the filters a reader stored", () => {
    expect(
      normalizeStatusBoardFilters({
        categories: ["art", " art ", "", 3],
        statuses: null,
        query: "  login  ",
      }),
    ).toEqual({ categories: ["art"], statuses: [], query: "  login  " });
    expect(normalizeStatusBoardFilters(undefined)).toEqual({
      categories: [],
      statuses: [],
      query: "",
    });
  });

  it("matches blocks by owner and status and ignores filters whose option is gone", () => {
    editor = createEditor();
    editor.commands.insertStatusBoard({
      block: {
        title: "Login screen",
        options,
        categoryOptions: [{ id: "art", label: "Art", color: "#a393ae" }],
        categoryId: "art",
      },
    });

    const board = () => editor.state.doc.firstChild!;
    const boardOptions = collectStatusBoardOptions(board());
    const block = board().firstChild!;

    const filters = { categories: ["art"], statuses: ["open"], query: "" };
    expect(activeStatusBoardFilters(filters, boardOptions)).toEqual(filters);
    expect(hasActiveStatusBoardFilters(filters)).toBe(true);
    expect(
      hasActiveStatusBoardFilters({ categories: [], statuses: [], query: "" }),
    ).toBe(false);
    expect(
      hasActiveStatusBoardFilters({ categories: [], statuses: [], query: "x" }),
    ).toBe(true);
    expect(countVisibleStatusBlocks(board(), filters)).toEqual({
      visible: 1,
      total: 1,
    });

    expect(statusBlockMatchesFilters(block, filters)).toBe(true);
    expect(
      statusBlockMatchesFilters(block, {
        categories: ["design"],
        statuses: [],
        query: "",
      }),
    ).toBe(false);
    expect(
      statusBlockMatchesFilters(block, {
        categories: [],
        statuses: ["done"],
        query: "",
      }),
    ).toBe(false);
    expect(
      countVisibleStatusBlocks(board(), {
        categories: ["design"],
        statuses: [],
        query: "",
      }),
    ).toEqual({ visible: 0, total: 1 });

    // the keyword matches the block title, ignoring case and padding
    expect(
      statusBlockMatchesFilters(block, {
        categories: [],
        statuses: [],
        query: "  LOGIN  ",
      }),
    ).toBe(true);
    expect(
      statusBlockMatchesFilters(block, {
        categories: [],
        statuses: [],
        query: "nothing like it",
      }),
    ).toBe(false);
    expect(
      countVisibleStatusBlocks(board(), {
        categories: [],
        statuses: [],
        query: "nothing like it",
      }),
    ).toEqual({ visible: 0, total: 1 });

    // a filter naming an option the board no longer has is dropped, so it
    // cannot hide every block with nothing to clear
    expect(
      activeStatusBoardFilters(
        { categories: ["deleted"], statuses: ["open"], query: "log" },
        boardOptions,
      ),
    ).toEqual({ categories: [], statuses: ["open"], query: "log" });
  });
});
