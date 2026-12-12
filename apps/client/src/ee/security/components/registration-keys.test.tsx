import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RegistrationKeys from "./registration-keys";

const role = { isAdmin: true };
const publicWorkspace = {
  selfRegistrationEnabled: true,
  selfRegistrationRequiresKey: true,
};

const generateRegistrationKeys = vi.fn(async () => [
  { key: "SDC-TEST-KEY-0001", expiresAt: "2027-01-01T00:00:00.000Z" },
]);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/{{(\w+)}}/g, (_match, name) => String(values?.[name] ?? "")),
    i18n: { language: "en-US" },
  }),
}));

vi.mock("@mantine/notifications", () => ({
  notifications: { show: vi.fn() },
}));

vi.mock("@/hooks/use-user-role.tsx", () => ({
  default: () => role,
}));

vi.mock("@/features/workspace/queries/workspace-query.ts", () => ({
  useWorkspacePublicDataQuery: () => ({ data: publicWorkspace }),
}));

vi.mock("@/features/workspace/services/workspace-service.ts", () => ({
  generateRegistrationKeys: (...args: unknown[]) =>
    generateRegistrationKeys(...(args as [])),
}));

function renderPanel() {
  const queryClient = new QueryClient();
  return render(
    <MantineProvider>
      <QueryClientProvider client={queryClient}>
        <RegistrationKeys />
      </QueryClientProvider>
    </MantineProvider>,
  );
}

afterEach(() => {
  cleanup();
  role.isAdmin = true;
  publicWorkspace.selfRegistrationEnabled = true;
  publicWorkspace.selfRegistrationRequiresKey = true;
  generateRegistrationKeys.mockClear();
});

describe("RegistrationKeys", () => {
  it("renders nothing for members", () => {
    role.isAdmin = false;

    renderPanel();

    expect(screen.queryByText("Self-registration keys")).toBeNull();
    expect(screen.queryByText("Generate keys")).toBeNull();
  });

  it("mints keys for admins and lists them", async () => {
    renderPanel();

    expect(screen.getByText("Self-registration keys")).toBeTruthy();

    fireEvent.click(screen.getByText("Generate keys"));

    await waitFor(() => {
      expect(generateRegistrationKeys).toHaveBeenCalledWith({
        count: 1,
        expiresInDays: 7,
      });
    });
    expect(await screen.findByText("SDC-TEST-KEY-0001")).toBeTruthy();
    expect(screen.getByText("Copy all")).toBeTruthy();
  });

  it("explains that keys stay inactive without the server secret", () => {
    publicWorkspace.selfRegistrationRequiresKey = false;

    renderPanel();

    expect(
      screen.getByText(
        "SELF_REGISTRATION_KEY_SECRET is not configured, so registration keys are not required and anyone can register. Set the secret and restart the instance before issuing keys.",
      ),
    ).toBeTruthy();
  });

  it("reminds admins to enable self-registration when it is off", () => {
    publicWorkspace.selfRegistrationEnabled = false;

    renderPanel();

    expect(
      screen.getByText(
        "Self-registration is currently turned off. Enable “Allow self-registration” in General settings to use these keys.",
      ),
    ).toBeTruthy();
  });
});
