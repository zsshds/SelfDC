import api from "@/lib/api-client";
import type { IPage } from "@/features/page/types/page.types.ts";

export type SharedTemplate = Pick<IPage, "id" | "title" | "icon">;
export const SHARED_TEMPLATES_PATH = "/shared-templates";
export const sharedTemplatesKey = ["selfdc-shared-templates"] as const;

export async function listSharedTemplates(): Promise<SharedTemplate[]> {
  const response = await api.post<SharedTemplate[]>("/selfdc-templates/list");
  return response.data;
}

export async function publishSharedTemplate(pageId: string): Promise<void> {
  await api.post("/selfdc-templates/publish", { pageId });
}

export async function removeSharedTemplate(templateId: string): Promise<void> {
  await api.post("/selfdc-templates/remove", { templateId });
}

export async function createPageFromSharedTemplate(input: {
  templateId: string;
  spaceId: string;
  parentPageId?: string;
}): Promise<IPage> {
  const response = await api.post<IPage>("/selfdc-templates/create-page", input);
  return response.data;
}
