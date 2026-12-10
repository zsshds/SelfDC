import i18n from "@/i18n.ts";
import type { StatusBlockAttributes } from "@docmost/editor-ext";

/**
 * Options a new status block starts with, translated for the reader's locale.
 * The ext keeps English fallbacks for HTML that carries no options of its own.
 */
export function buildStatusBlockAttrs(
  overrides: Partial<StatusBlockAttributes> = {},
): Partial<StatusBlockAttributes> {
  return {
    options: [
      { id: "not-started", label: i18n.t("Not started"), color: "gray" },
      { id: "in-progress", label: i18n.t("In progress"), color: "blue" },
      { id: "done", label: i18n.t("Done"), color: "green" },
    ],
    categoryOptions: [
      { id: "art", label: i18n.t("Art"), color: "purple" },
      { id: "design", label: i18n.t("Design"), color: "yellow" },
      { id: "engineering", label: i18n.t("Engineering"), color: "blue" },
    ],
    ...overrides,
  };
}
