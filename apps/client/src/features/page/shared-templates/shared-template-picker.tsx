import { useState } from "react";
import { ActionIcon, Button, Group, Loader, Modal, Stack, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { IconTrash } from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import useUserRole from "@/hooks/use-user-role.tsx";
import { listSharedTemplates, removeSharedTemplate, sharedTemplatesKey } from "./shared-template-service.ts";

interface SharedTemplatePickerProps {
  opened: boolean;
  onClose: () => void;
  onChoose: (templateId: string) => Promise<void>;
}

export function SharedTemplatePicker({ opened, onClose, onChoose }: SharedTemplatePickerProps) {
  const { t } = useTranslation();
  const { isAdmin } = useUserRole();
  const cache = useQueryClient();
  const [creating, setCreating] = useState<string>();
  const templates = useQuery({
    queryKey: sharedTemplatesKey,
    queryFn: listSharedTemplates,
    enabled: opened,
  });
  const remove = useMutation({
    mutationFn: removeSharedTemplate,
    onSuccess: () => cache.invalidateQueries({ queryKey: sharedTemplatesKey }),
    onError: () => notifications.show({ color: "red", message: t("Could not remove shared template") }),
  });

  async function createPage(templateId: string) {
    setCreating(templateId);
    try {
      await onChoose(templateId);
      onClose();
    } catch {
      notifications.show({ color: "red", message: t("Failed to create page") });
    } finally {
      setCreating(undefined);
    }
  }

  function confirmRemove(templateId: string) {
    modals.openConfirmModal({
      title: t("Remove shared template"),
      children: <Text size="sm">{t("Existing pages created from this template will not change.")}</Text>,
      labels: { confirm: t("Remove"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: () => remove.mutate(templateId),
    });
  }

  return (
    <Modal opened={opened} onClose={onClose} title={t("Shared page templates")}>
      {templates.isPending && <Loader size="sm" />}
      {templates.isError && <Text c="red">{t("Could not load shared templates")}</Text>}
      {templates.data?.length === 0 && <Text c="dimmed">{t("No shared templates yet")}</Text>}
      <Stack gap="xs">
        {templates.data?.map((template) => (
          <Group key={template.id} justify="space-between" wrap="nowrap">
            <Text truncate>{template.icon} {template.title || t("Untitled")}</Text>
            <Group gap="xs" wrap="nowrap">
              <Button size="xs" variant="light" loading={creating === template.id} disabled={!!creating || remove.isPending}
                onClick={() => { void createPage(template.id); }}>
                {t("Create page")}
              </Button>
              {isAdmin && (
                <ActionIcon color="red" variant="subtle" aria-label={t("Remove shared template")}
                  disabled={!!creating || remove.isPending} onClick={() => confirmRemove(template.id)}>
                  <IconTrash size={16} />
                </ActionIcon>
              )}
            </Group>
          </Group>
        ))}
      </Stack>
    </Modal>
  );
}
