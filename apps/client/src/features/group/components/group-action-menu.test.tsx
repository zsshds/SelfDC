import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import GroupActionMenu from "./group-action-menu";
import { IGroup } from "@/features/group/types/group.types";

const role = { isAdmin: true };

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/{{(\w+)}}/g, (_match, name) => String(values?.[name] ?? "")),
    i18n: { language: "en-US" },
  }),
}));

vi.mock("@/hooks/use-user-role.tsx", () => ({
  default: () => role,
}));

vi.mock("@/ee/hooks/use-feature", () => ({
  useHasFeature: () => false,
}));

vi.mock("@/features/group/queries/group-query", () => ({
  useGroupQuery: () => ({ data: undefined }),
  useDeleteGroupMutation: () => ({ mutateAsync: vi.fn() }),
}));

const GROUP = {
  id: "g-1",
  name: "Planning",
  description: "",
  isDefault: false,
  memberCount: 1,
} as unknown as IGroup;

function renderMenu() {
  const queryClient = new QueryClient();
  return render(
    <MantineProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <GroupActionMenu group={GROUP} />
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

afterEach(() => {
  cleanup();
  role.isAdmin = true;
});

describe("GroupActionMenu", () => {
  it("shows the actions menu to admins", () => {
    renderMenu();

    expect(
      screen.getByLabelText("Group actions for Planning"),
    ).toBeTruthy();
  });

  it("renders nothing for members", () => {
    role.isAdmin = false;

    renderMenu();

    expect(screen.queryByLabelText("Group actions for Planning")).toBeNull();
    expect(screen.queryByText("Edit group")).toBeNull();
    expect(screen.queryByText("Delete group")).toBeNull();
  });
});
