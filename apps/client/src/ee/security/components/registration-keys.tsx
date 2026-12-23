import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Code,
  CopyButton,
  Group,
  NumberInput,
  Stack,
  Text,
  Title,
  Tooltip,
  ActionIcon,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCheck, IconCopy, IconInfoCircle, IconKey } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import useUserRole from "@/hooks/use-user-role.tsx";
import { useWorkspacePublicDataQuery } from "@/features/workspace/queries/workspace-query.ts";
import { generateRegistrationKeys } from "@/features/workspace/services/workspace-service.ts";
import { IGeneratedRegistrationKey } from "@/features/workspace/types/workspace.types.ts";

const MAX_COUNT = 50;
const MAX_DAYS = 365;

/**
 * Admin-only panel for minting self-registration keys.
 *
 * The page that renders this is already admin-gated; the role check here keeps
 * the panel hidden if it is ever embedded somewhere else, and the server
 * endpoint refuses non-admins regardless.
 */
export default function RegistrationKeys() {
  const { t } = useTranslation();
  const { isAdmin } = useUserRole();
  const { data: publicWorkspace } = useWorkspacePublicDataQuery();

  const [count, setCount] = useState<number>(1);
  const [days, setDays] = useState<number>(7);
  const [generating, setGenerating] = useState(false);
  const [keys, setKeys] = useState<IGeneratedRegistrationKey[]>([]);

  if (!isAdmin) {
    return null;
  }

  const requiresKey = publicWorkspace?.selfRegistrationRequiresKey === true;
  const selfRegistrationEnabled = publicWorkspace?.selfRegistrationEnabled === true;

  async function handleGenerate() {
    setGenerating(true);
    try {
      const generated = await generateRegistrationKeys({
        count: count,
        expiresInDays: days,
      });
      setKeys((previous) => [...generated, ...previous]);
      notifications.show({
        color: "teal",
        message: t("Generated {{count}} registration keys", {
          count: generated.length,
        }),
      });
    } catch (err: any) {
      notifications.show({
        color: "red",
        message:
          err?.response?.data?.message ??
          t("Could not generate registration keys"),
      });
    } finally {
      setGenerating(false);
    }
  }

  const allKeys = keys.map((item) => item.key).join("\n");

  return (
    <Stack gap="md">
      <div>
        <Title order={4}>{t("Self-registration keys")}</Title>
        <Text size="sm" c="dimmed">
          {t(
            "A registration key lets someone create their own account while self-registration stays open. Keys are signed by the server secret and expire on their own; they are not stored.",
          )}
        </Text>
      </div>

      {!requiresKey && (
        <Alert
          icon={<IconInfoCircle size={16} />}
          color="yellow"
          variant="light"
        >
          {t(
            "SELF_REGISTRATION_KEY_SECRET is not configured, so registration keys are not required and anyone can register. Set the secret and restart the instance before issuing keys.",
          )}
        </Alert>
      )}

      {requiresKey && !selfRegistrationEnabled && (
        <Alert
          icon={<IconInfoCircle size={16} />}
          color="blue"
          variant="light"
        >
          {t(
            "Self-registration is currently turned off. Enable “Allow self-registration” in General settings to use these keys.",
          )}
        </Alert>
      )}

      <Group align="flex-end" gap="md">
        <NumberInput
          label={t("Keys")}
          value={count}
          onChange={(value) => setCount(Number(value) || 1)}
          min={1}
          max={MAX_COUNT}
          w={110}
        />
        <NumberInput
          label={t("Valid for (days)")}
          value={days}
          onChange={(value) => setDays(Number(value) || 1)}
          min={1}
          max={MAX_DAYS}
          w={150}
        />
        <Tooltip
          label={t("Configure SELF_REGISTRATION_KEY_SECRET first")}
          disabled={requiresKey}
        >
          <Button
            leftSection={<IconKey size={16} />}
            loading={generating}
            disabled={!requiresKey}
            onClick={handleGenerate}
          >
            {t("Generate keys")}
          </Button>
        </Tooltip>
      </Group>

      {keys.length > 0 && (
        <Card withBorder radius="sm" p="md">
          <Group justify="space-between" mb="xs">
            <Text fw={500}>{t("Generated keys")}</Text>
            <CopyButton value={allKeys} timeout={2000}>
              {({ copied, copy }) => (
                <Button
                  variant="light"
                  size="xs"
                  leftSection={
                    copied ? <IconCheck size={14} /> : <IconCopy size={14} />
                  }
                  onClick={copy}
                >
                  {copied ? t("Copied") : t("Copy all")}
                </Button>
              )}
            </CopyButton>
          </Group>

          <Stack gap="xs">
            {keys.map((item) => (
              <Group key={item.key} justify="space-between" wrap="nowrap">
                <Code style={{ wordBreak: "break-all" }}>{item.key}</Code>
                <Group gap="sm" wrap="nowrap">
                  <Text size="xs" c="dimmed">
                    {t("Expires {{date}}", {
                      date: new Date(item.expiresAt).toLocaleString(),
                    })}
                  </Text>
                  <CopyButton value={item.key} timeout={2000}>
                    {({ copied, copy }) => (
                      <ActionIcon
                        variant="subtle"
                        onClick={copy}
                        aria-label={t("Copy registration key")}
                      >
                        {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                      </ActionIcon>
                    )}
                  </CopyButton>
                </Group>
              </Group>
            ))}
          </Stack>

          <Text size="xs" c="dimmed" mt="sm">
            {t(
              "Keys stay valid until they expire and can be given to several people. They disappear from this page on reload, so copy them now.",
            )}
          </Text>
        </Card>
      )}
    </Stack>
  );
}
