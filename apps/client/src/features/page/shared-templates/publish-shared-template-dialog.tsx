import {
  Button,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchSuggestionsQuery } from "@/features/search/queries/search-query";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import { getApiErrorMessage } from "@/lib/api-error.ts";
import {
  publishSharedTemplate,
  sharedTemplatesKey,
} from "./shared-template-service.ts";

export function PublishSharedTemplateDialog({
  onClose,
}: {
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const workspace = useAtomValue(workspaceAtom);
  const [search, setSearch] = useState("");
  const [query] = useDebouncedValue(search.trim(), 250);
  const [selected, setSelected] = useState<{ id: string; title: string }>();
  const matches = useSearchSuggestionsQuery({
    query,
    includePages: true,
    limit: 25,
    preload: true,
  });
  const pages = (matches.data?.pages ?? []).filter(
    (page) => page.spaceId !== workspace?.settings?.selfdcTemplateSpaceId,
  );
  const publish = useMutation({
    mutationFn: publishSharedTemplate,
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: sharedTemplatesKey });
      notifications.show({ message: t("Shared template saved") });
      onClose();
    },
  });

  return (
    <Modal opened onClose={onClose} title={t("New shared template")}>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          {t(
            "A copy of this page and its attachments will be visible to workspace members. The original page is unchanged.",
          )}
        </Text>
        <TextInput
          label={t("Search existing pages")}
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
        {matches.isPending && <Loader size="sm" />}
        {matches.isError && (
          <Text c="red" role="alert">
            {t("Could not load pages")}
          </Text>
        )}
        {matches.isSuccess && pages.length === 0 && (
          <Text c="dimmed">{t("No pages found")}</Text>
        )}
        {pages.map((page) => (
          <Button
            key={page.id}
            justify="start"
            variant={selected?.id === page.id ? "light" : "default"}
            aria-pressed={selected?.id === page.id}
            disabled={publish.isPending}
            onClick={() =>
              setSelected({ id: page.id, title: page.title || t("Untitled") })
            }
          >
            {page.title || t("Untitled")}
          </Button>
        ))}
        {selected && (
          <Text size="sm">
            {t("Selected page: {{title}}", { title: selected.title })}
          </Text>
        )}
        {publish.isError && (
          <Text c="red" role="alert">
            {getApiErrorMessage(
              publish.error,
              t("Could not save shared template"),
            )}
          </Text>
        )}
        <Group justify="end">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button
            disabled={!selected}
            loading={publish.isPending}
            onClick={() => publish.mutate(selected.id)}
          >
            {t("Save as shared template")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
