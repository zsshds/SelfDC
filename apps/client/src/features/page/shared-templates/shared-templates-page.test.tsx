import { MantineProvider } from "@mantine/core";
import { ModalsProvider } from "@mantine/modals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import type { ICurrentUser } from "@/features/user/types/user.types.ts";
import api from "@/lib/api-client";
import { SpaceRole, UserRole } from "@/lib/types.ts";
import SharedTemplatesPage from "./shared-templates-page.tsx";

vi.mock("@/main.tsx", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { queryClient: new QueryClient() };
});

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const snapshot = { id: "agenda-template", title: "Weekly agenda", icon: "" };
const origin = {
  id: "draft-agenda",
  title: "Original planning page",
  spaceId: "planning",
};
const editableSpace = {
  id: "planning",
  name: "Planning",
  slug: "planning",
  membership: { role: SpaceRole.WRITER },
};

function renderAs(role: UserRole, initialTemplates = [snapshot]) {
  let templates = [...initialTemplates];
  const call = vi.spyOn(api, "post").mockImplementation(async (url, body) => {
    const data = body as {
      pageId?: string;
      templateId?: string;
      spaceId?: string;
    };
    switch (url) {
      case "/selfdc-templates/list":
        return { data: templates };
      case "/search/suggest":
        return { data: { pages: [origin] } };
      case "/selfdc-templates/publish":
        if (data.pageId !== origin.id) throw new Error("Wrong source page");
        templates = [...templates, snapshot];
        return { data: snapshot };
      case "/selfdc-templates/remove":
        templates = templates.filter(({ id }) => id !== data.templateId);
        return { data: null };
      case "/spaces":
        return {
          data: {
            items: [
              editableSpace,
              {
                id: "read-only",
                name: "Reference space",
                membership: { role: SpaceRole.READER },
              },
              {
                id: "archived",
                name: "Old space",
                archivedAt: "2026-12-08",
                membership: { role: SpaceRole.WRITER },
              },
              {
                id: "catalog",
                name: "Catalog space",
                membership: { role: SpaceRole.ADMIN },
              },
            ],
            meta: { hasNextPage: false },
          },
        };
      case "/selfdc-templates/create-page":
        if (
          data.spaceId !== editableSpace.id ||
          data.templateId !== snapshot.id
        )
          throw new Error("Wrong template or space");
        return {
          data: {
            id: "new-page",
            slugId: "newpage",
            spaceId: editableSpace.id,
            title: snapshot.title,
          },
        };
      default:
        throw new Error(`Unexpected API: ${url}`);
    }
  });
  const store = createStore();
  store.set(currentUserAtom, {
    user: { role },
    workspace: {
      id: "workspace",
      settings: { selfdcTemplateSpaceId: "catalog" },
    },
  } as ICurrentUser);
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const i18n = createInstance({
    lng: "en",
    resources: { en: { translation: {} } },
    initAsync: false,
  });
  void i18n.init();
  render(
    <I18nextProvider i18n={i18n}>
      <Provider store={store}>
        <QueryClientProvider client={query}>
          <MantineProvider env="test">
            <ModalsProvider>
              <HelmetProvider>
                <MemoryRouter initialEntries={["/shared-templates"]}>
                  <Routes>
                    <Route
                      path="/shared-templates"
                      element={<SharedTemplatesPage />}
                    />
                    <Route
                      path="/s/planning/p/:pageSlug"
                      element={<h1>New planning page</h1>}
                    />
                  </Routes>
                </MemoryRouter>
              </HelmetProvider>
            </ModalsProvider>
          </MantineProvider>
        </QueryClientProvider>
      </Provider>
    </I18nextProvider>,
  );
  return call;
}

it("publishes a selected page from the empty catalog for an administrator", async () => {
  renderAs(UserRole.ADMIN, []);
  await screen.findByText("No shared templates yet");
  fireEvent.click(screen.getByRole("button", { name: "New shared template" }));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(
    dialog.getByRole("textbox", { name: "Search existing pages" }),
    { target: { value: "Planning" } },
  );
  fireEvent.click(await dialog.findByRole("button", { name: origin.title }));
  fireEvent.click(
    dialog.getByRole("button", { name: "Save as shared template" }),
  );
  expect(await screen.findByText(snapshot.title)).toBeTruthy();
});

it("lets members use a template in an active writable destination", async () => {
  renderAs(UserRole.MEMBER);
  const use = await screen.findByRole("button", { name: "Use template" });
  expect(
    screen.queryByRole("button", { name: "New shared template" }),
  ).toBeNull();
  expect(
    screen.queryByRole("button", { name: /Remove shared template/ }),
  ).toBeNull();
  fireEvent.click(use);
  const dialog = within(await screen.findByRole("dialog"));
  const target = await dialog.findByRole("button", { name: "Planning" });
  for (const space of ["Reference space", "Old space", "Catalog space"]) {
    expect(dialog.queryByRole("button", { name: space })).toBeNull();
  }
  fireEvent.click(target);
  fireEvent.click(dialog.getByRole("button", { name: "Create page" }));
  expect(
    await screen.findByRole("heading", { name: "New planning page" }),
  ).toBeTruthy();
});

it("removes a shared template only after admin confirmation", async () => {
  const call = renderAs(UserRole.OWNER);
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Remove shared template: Weekly agenda",
    }),
  );
  expect(
    call.mock.calls.some(([url]) => url === "/selfdc-templates/remove"),
  ).toBe(false);
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Remove" }));
  expect(await screen.findByText("No shared templates yet")).toBeTruthy();
});
