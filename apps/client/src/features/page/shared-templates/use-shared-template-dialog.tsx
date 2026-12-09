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
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { buildPageUrl } from "@/features/page/page.utils.ts";
import { invalidateOnCreatePage } from "@/features/page/queries/page-query.ts";
import { getSpaces } from "@/features/space/services/space-service.ts";
import type { ISpace } from "@/features/space/types/space.types.ts";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import { getApiErrorMessage } from "@/lib/api-error.ts";
import { SpaceRole } from "@/lib/types.ts";
import {
  createPageFromSharedTemplate,
  type SharedTemplate,
} from "./shared-template-service.ts";

interface UseSharedTemplateDialogProps {
  template: SharedTemplate;
  onClose: () => void;
}

export function UseSharedTemplateDialog({
  template,
  onClose,
}: UseSharedTemplateDialogProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const workspace = useAtomValue(workspaceAtom);
  const [search, setSearch] = useState("");
  const [query] = useDebouncedValue(search.trim(), 250);
  const [selected, setSelected] = useState<ISpace>();
  const matches = useInfiniteQuery({
    queryKey: ["shared-template-destinations", workspace?.id, query],
    queryFn: ({ pageParam }) =>
      getSpaces({ query, cursor: pageParam, status: "active", limit: 30 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) =>
      last.meta.hasNextPage ? last.meta.nextCursor : undefined,
  });
  const spaces = (
    matches.data?.pages.flatMap((page) => page.items) ?? []
  ).filter(
    (space) =>
      !space.archivedAt &&
      space.id !== workspace?.settings?.selfdcTemplateSpaceId &&
      (space.membership?.role === SpaceRole.ADMIN ||
        space.membership?.role === SpaceRole.WRITER),
  );
  const create = useMutation({
    mutationFn: (space: ISpace) =>
      createPageFromSharedTemplate({
        templateId: template.id,
        spaceId: space.id,
      }),
    onSuccess: (page, space) => {
      invalidateOnCreatePage(page);
      onClose();
      navigate(buildPageUrl(space.slug, page.slugId, page.title));
    },
  });

  return (
    <Modal opened onClose={onClose} title={t("Use template")}>
      <Stack gap="sm">
        <Text fw={500}>{template.title || t("Untitled")}</Text>
        <TextInput
          label={t("Search destination spaces")}
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
        {matches.isPending && <Loader size="sm" />}
        {matches.isError && (
          <Text c="red" role="alert">
            {t("Could not load spaces")}
          </Text>
        )}
        {matches.isSuccess && !matches.hasNextPage && spaces.length === 0 && (
          <Text c="dimmed">{t("No writable spaces found")}</Text>
        )}
        {spaces.map((space) => (
          <Button
            key={space.id}
            justify="start"
            variant={selected?.id === space.id ? "light" : "default"}
            aria-pressed={selected?.id === space.id}
            disabled={create.isPending}
            onClick={() => setSelected(space)}
          >
            {space.name}
          </Button>
        ))}
        {matches.hasNextPage && (
          <Button
            variant="subtle"
            loading={matches.isFetchingNextPage}
            onClick={() => {
              void matches.fetchNextPage();
            }}
          >
            {t("Load more")}
          </Button>
        )}
        {selected && (
          <Text size="sm">
            {t("Destination: {{name}}", { name: selected.name })}
          </Text>
        )}
        {create.isError && (
          <Text c="red" role="alert">
            {getApiErrorMessage(create.error, t("Failed to create page"))}
          </Text>
        )}
        <Group justify="end">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button
            disabled={!selected}
            loading={create.isPending}
            onClick={() => create.mutate(selected)}
          >
            {t("Create page")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
