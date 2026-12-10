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
  Timeline,
  toDateString,
} from "@docmost/editor-ext";
import StatusBlockView from "../status-block/status-block-view";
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
      { id: "art", label: "Art", color: "purple" },
      { id: "design", label: "Design", color: "yellow" },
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
