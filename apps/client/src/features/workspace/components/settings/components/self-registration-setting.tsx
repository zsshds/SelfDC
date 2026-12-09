import { useState } from "react";
import { Group, Switch, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom.ts";
import { updateWorkspace } from "@/features/workspace/services/workspace-service.ts";

export default function SelfRegistrationSetting() {
  const { t } = useTranslation();
  const [workspace, setWorkspace] = useAtom(workspaceAtom);
  const [saving, setSaving] = useState(false);

  async function save(enabled: boolean) {
    setSaving(true);
    try {
      setWorkspace(await updateWorkspace({ selfRegistrationEnabled: enabled }));
    } catch {
      notifications.show({ color: "red", message: t("Could not update self-registration") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Group justify="space-between" wrap="nowrap" gap="xl">
      <div>
        <Text>{t("Allow self-registration")}</Text>
        <Text size="sm" c="dimmed">
          {t("Anyone who can reach this workspace can join as a member without email verification.")}
        </Text>
      </div>
      <Switch
        aria-label={t("Allow self-registration")}
        checked={workspace?.settings?.selfRegistrationEnabled === true}
        disabled={saving || workspace?.enforceSso}
        onChange={(event) => { void save(event.currentTarget.checked); }}
      />
    </Group>
  );
}
