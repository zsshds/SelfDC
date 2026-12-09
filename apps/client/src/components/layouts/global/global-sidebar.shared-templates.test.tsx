import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import GlobalSidebar from "./global-sidebar";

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

afterEach(() => vi.unstubAllGlobals());

it("links to community shared templates without a paid entitlement", () => {
  const cache = new QueryClient({
    defaultOptions: { queries: { enabled: false } },
  });
  render(
    <QueryClientProvider client={cache}>
      <MantineProvider env="test">
        <MemoryRouter initialEntries={["/home"]}>
          <GlobalSidebar />
        </MemoryRouter>
      </MantineProvider>
    </QueryClientProvider>,
  );
  expect(
    screen.getByRole("link", { name: "Shared templates" }).getAttribute("href"),
  ).toBe("/shared-templates");
});
