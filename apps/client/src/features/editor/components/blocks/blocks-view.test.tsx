import { MantineProvider } from "@mantine/core";
import { EditorContent } from "@tiptap/react";
import { Editor, type Extensions } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  Calendar,
  Kanban,
  StatusBlock,
  StatusBoard,
  Timeline,
  toDateString,
} from "@docmost/editor-ext";
import StatusBlockView from "../status-block/status-block-view";
import StatusBoardView from "../status-board/status-board-view";
import { getBoardFilters } from "../status-board/filter-store";
import { getDefaultStore } from "jotai";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom";
import KanbanView from "../kanban/kanban-view";
import TimelineView from "../timeline/timeline-view";
import CalendarView from "../calendar/calendar-view";

vi.mock("@/i18n.ts", () => ({
  default: { resolvedLanguage: "en-US", language: "en-US", t: (key: string) => key },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values
        ? key.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, name) =>
            String(values[name] ?? ""),
          )
        : key,
  }),
}));

beforeAll(() => {
  window.matchMedia ??= (media) =>
    ({
      media,
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList;
  window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= () => {};
  (window as any).visualViewport ??= {
    addEventListener() {},
    removeEventListener() {},
  };
  (document as any).fonts ??= {
    addEventListener() {},
    removeEventListener() {},
  };
});

let editor: Editor;
afterEach(() => editor?.destroy());

const mount = (extensions: Extensions) => {
  editor = new Editor({ extensions, content: "<p></p>" });
  render(
    <MantineProvider>
      <EditorContent editor={editor} />
    </MantineProvider>,
  );
  return editor;
};

const mountStatusBlock = () => {
  const editor = mount([
    StarterKit,
    StatusBlock.configure({ view: StatusBlockView }),
  ]);
  editor.commands.insertStatusBlock({
    options: [
      { id: "open", label: "Open", color: "red" },
      { id: "done", label: "Done", color: "green" },
    ],
    categoryOptions: [
      { id: "art", label: "Art", color: "#a393ae" },
      { id: "design", label: "Design", color: "#c3a65c" },
    ],
    createdById: "user-1",
    createdBy: "Ada",
  });
  return editor;
};

describe("status block node view", () => {
  it("shows who created the block", async () => {
    mountStatusBlock();
    expect(await screen.findByText("Creator: Ada")).toBeTruthy();
  });

  it("assigns a category from the owner pill", async () => {
    const editor = mountStatusBlock();
    const category = await screen.findByRole("button", { name: "Set category" });
    expect(category.textContent).toBe("Unassigned");

    fireEvent.click(category);
    fireEvent.click(await screen.findByRole("button", { name: "Art" }));

    await waitFor(() => {
      const attrs = editor.getJSON().content!.find(
        (node) => node.type === "statusBlock",
      )!.attrs;
      expect(attrs!.categoryId).toBe("art");
    });
    expect(category.textContent).toBe("Art");
  });
  it("renders the title, the selected status and its content", async () => {
    mountStatusBlock();

    expect(await screen.findByDisplayValue("")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set status" })).toHaveProperty(
      "textContent",
      "Open",
    );
    expect(
      document.querySelector('[data-type="statusBlock"] [data-node-view-content]'),
    ).not.toBeNull();
  });

  it("writes the title back to the node attributes", async () => {
    mountStatusBlock();
    const title = await screen.findByLabelText("Status block title");

    fireEvent.change(title, { target: { value: "Login flow" } });

    const attrs = editor.getJSON().content!.find(
      (node) => node.type === "statusBlock",
    )!.attrs;
    expect(attrs!.title).toBe("Login flow");
  });
});

describe("kanban node view", () => {
  it("adds a card to a list", async () => {
    const editor = mount([StarterKit, Kanban.configure({ view: KanbanView })]);
    editor.commands.insertKanban();

    const addCard = await screen.findAllByRole("button", { name: "Add card" });
    fireEvent.click(addCard[0]);

    await waitFor(() => {
      const columns = editor.getJSON().content!.find(
        (node) => node.type === "kanban",
      )!.attrs!.columns;
      expect(columns[0].cards).toHaveLength(1);
      expect(columns[0].cards[0].text).toBe("New card");
    });
  });
});

describe("timeline node view", () => {
  it("adds a dated item", async () => {
    const editor = mount([
      StarterKit,
      Timeline.configure({ view: TimelineView }),
    ]);
    editor.commands.insertTimeline();

    fireEvent.click(await screen.findByRole("button", { name: "Add item" }));

    await waitFor(() => {
      const rows = editor.getJSON().content!.find(
        (node) => node.type === "timeline",
      )!.attrs!.rows;
      expect(rows).toHaveLength(1);
      expect(rows[0].start).toBe(toDateString(new Date()));
    });
  });
});

describe("calendar node view", () => {
  it("adds an event on the clicked day", async () => {
    const editor = mount([
      StarterKit,
      Calendar.configure({ view: CalendarView }),
    ]);
    editor.commands.insertCalendar();

    const addEvent = await screen.findAllByRole("button", {
      name: "Add event",
    });
    fireEvent.click(addEvent[0]);

    await waitFor(() => {
      const events = editor.getJSON().content!.find(
        (node) => node.type === "calendar",
      )!.attrs!.events;
      expect(events).toHaveLength(1);
      expect(events[0].label).toBe("New event");
    });
  });
});

describe("creator line", () => {
  it("is shown on the blocks a board holds as well", async () => {
    const editor = mount([
      StarterKit,
      StatusBlock.configure({ view: StatusBlockView }),
      StatusBoard.configure({ view: StatusBoardView }),
    ]);
    editor.commands.insertStatusBoard({
      block: { createdBy: "Ada" },
    });

    await screen.findByRole("button", { name: "Add status block" });
    expect(screen.getByText("Creator: Ada")).toBeTruthy();
  });
});

describe("status board node view", () => {
  const mountBoard = () => {
    const editor = mount([
      StarterKit,
      StatusBlock.configure({ view: StatusBlockView }),
      StatusBoard.configure({ view: StatusBoardView }),
    ]);
    editor.commands.insertStatusBoard();
    return editor;
  };

  it("adds another status block to the board, with its author", async () => {
    getDefaultStore().set(currentUserAtom, {
      user: { id: "user-1", name: "Ada" },
      workspace: { id: "workspace-1" },
    } as any);
    const editor = mountBoard();

    fireEvent.click(await screen.findByRole("button", { name: "Add status block" }));

    await waitFor(() => {
      const board = editor.getJSON().content!.find(
        (node) => node.type === "statusBoard",
      )!;
      expect(board.content).toHaveLength(2);
      expect((board.content![1] as { attrs?: unknown }).attrs).toMatchObject({
        createdById: "user-1",
        createdBy: "Ada",
      });
    });

    getDefaultStore().set(currentUserAtom, null);
  });

  it("hides the blocks that a filter excludes", async () => {
    const editor = mountBoard();

    const filter = await screen.findByRole("button", { name: "Category" });
    fireEvent.click(filter);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Art" }));

    await waitFor(() => {
      const board = editor.getJSON().content!.find(
        (node) => node.type === "statusBoard",
      )!;
      // the filter belongs to this reader, not to the document
      expect(getBoardFilters(board.attrs!.id as string)).toEqual({
        categories: ["art"],
        statuses: [],
        query: "",
      });
    });

    const block = document.querySelector('[data-type="statusBlock"]')!;
    expect(block.className).toMatch(/hidden/);
    expect(screen.getByText("No status blocks match these filters")).toBeTruthy();
  });

  it("hides the blocks whose title does not match the keyword", async () => {
    const editor = mount([
      StarterKit,
      StatusBlock.configure({ view: StatusBlockView }),
      StatusBoard.configure({ view: StatusBoardView }),
    ]);
    editor.commands.insertStatusBoard({ block: { title: "Login screen" } });
    fireEvent.click(
      await screen.findByRole("button", { name: "Add status block" }),
    );

    const search = await screen.findByRole("textbox", {
      name: "Search block titles",
    });
    fireEvent.change(search, { target: { value: "login" } });

    await waitFor(() => {
      const board = editor.getJSON().content!.find(
        (node) => node.type === "statusBoard",
      )!;
      expect(getBoardFilters(board.attrs!.id as string)).toEqual({
        categories: [],
        statuses: [],
        query: "login",
      });
    });

    const blocks = [
      ...document.querySelectorAll('[data-type="statusBlock"]'),
    ];
    expect(blocks).toHaveLength(2);
    expect(blocks[0].className).not.toMatch(/hidden/);
    expect(blocks[1].className).toMatch(/hidden/);
  });
});

describe("status block in read mode", () => {
  it("still lets a reader with write permission change the status", async () => {
    const editor = mountStatusBlock();
    (editor.storage as unknown as Record<string, unknown>).pageWritable = true;
    editor.setEditable(false);

    const status = await screen.findByRole("button", { name: "Set status" });
    expect(status.hasAttribute("data-readonly")).toBe(false);

    fireEvent.click(status);
    fireEvent.click(await screen.findByRole("button", { name: "Done" }));

    await waitFor(() => {
      const attrs = editor.getJSON().content!.find(
        (node) => node.type === "statusBlock",
      )!.attrs;
      expect(attrs!.selectedId).toBe("done");
    });
  });

  it("leaves the pills inert for a reader who cannot write the page", async () => {
    const editor = mountStatusBlock();
    editor.setEditable(false);

    const status = await screen.findByRole("button", { name: "Set status" });
    expect(status.hasAttribute("data-readonly")).toBe(true);

    fireEvent.click(status);
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });
});
