import {
  Button,
  Container,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DocumentTitle } from "@/components/ui/document-title.tsx";
import useUserRole from "@/hooks/use-user-role.tsx";
import { getApiErrorMessage } from "@/lib/api-error.ts";
import { PublishSharedTemplateDialog } from "./publish-shared-template-dialog.tsx";
import { UseSharedTemplateDialog } from "./use-shared-template-dialog.tsx";
import {
  listSharedTemplates,
  removeSharedTemplate,
  sharedTemplatesKey,
  type SharedTemplate,
} from "./shared-template-service.ts";

export default function SharedTemplatesPage() {
  const { t } = useTranslation();
  const { isAdmin } = useUserRole();
  const cache = useQueryClient();
  const [publishing, setPublishing] = useState(false);
  const [usingTemplate, setUsingTemplate] = useState<SharedTemplate>();
  const templates = useQuery({
    queryKey: sharedTemplatesKey,
    queryFn: listSharedTemplates,
  });
  const remove = useMutation({
    mutationFn: removeSharedTemplate,
    onSuccess: () => cache.invalidateQueries({ queryKey: sharedTemplatesKey }),
    onError: (error) =>
      notifications.show({
        message: getApiErrorMessage(
          error,
          t("Could not remove shared template"),
        ),
        color: "red",
      }),
  });

  function confirmRemoval(template: SharedTemplate) {
    modals.openConfirmModal({
      title: t("Remove shared template"),
      children: (
        <Text size="sm">
          {t("Existing pages created from this template will not change.")}
        </Text>
      ),
      labels: { confirm: t("Remove"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: () => remove.mutate(template.id),
    });
  }

  return (
    <Container size={900} py="xl">
      <DocumentTitle title={t("Shared templates")} />
      <Stack>
        <Group justify="space-between">
          <Title order={1}>{t("Shared templates")}</Title>
          {isAdmin && (
            <Button onClick={() => setPublishing(true)}>
              {t("New shared template")}
            </Button>
          )}
        </Group>
        {templates.isPending && <Loader size="sm" />}
        {templates.isError && (
          <Text c="red" role="alert">
            {t("Could not load shared templates")}
          </Text>
        )}
        {templates.data?.length === 0 && (
          <Text c="dimmed">{t("No shared templates yet")}</Text>
        )}
        {templates.data?.map((template) => {
          const title = template.title || t("Untitled");
          return (
            <Paper key={template.id} withBorder p="md">
              <Group justify="space-between">
                <Text>
                  {template.icon && `${template.icon} `}
                  {title}
                </Text>
                <Group gap="xs">
                  <Button
                    variant="light"
                    size="xs"
                    onClick={() => setUsingTemplate(template)}
                  >
                    {t("Use template")}
                  </Button>
                  {isAdmin && (
                    <Button
                      variant="subtle"
                      color="red"
                      size="xs"
                      disabled={remove.isPending}
                      aria-label={t("Remove shared template: {{title}}", {
                        title,
                      })}
                      onClick={() => confirmRemoval(template)}
                    >
                      {t("Remove")}
                    </Button>
                  )}
                </Group>
              </Group>
            </Paper>
          );
        })}
      </Stack>
      {publishing && (
        <PublishSharedTemplateDialog onClose={() => setPublishing(false)} />
      )}
      {usingTemplate && (
        <UseSharedTemplateDialog
          template={usingTemplate}
          onClose={() => setUsingTemplate(undefined)}
        />
      )}
    </Container>
  );
}
