import { useState, type CSSProperties } from "react";
import { ActionIcon, Button, Divider, Popover, Stack } from "@mantine/core";
import { IconCheck, IconChevronDown, IconPlus, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  DEFAULT_BLOCK_COLOR,
  MAX_STATUS_BLOCK_OPTIONS,
  generateNodeId,
  type StatusBlockOption,
} from "@docmost/editor-ext";
import { BlockField } from "../blocks/block-field";
import { InlineColorPalette } from "../blocks/inline-color-palette";
import { colorChip, colorSoft, colorText, colorVar } from "../blocks/colors";
import classes from "./status-block.module.css";

type FieldKind = "status" | "category";

/**
 * One option field of the status block: a pill showing the current value that
 * opens both the picker and the editor for the field's own option list.
 *
 * `canEdit` is the page-level write permission, not the editor's read mode: a
 * reader looking at a page in view mode can still move a block along.
 */
export function OptionPill({
  kind,
  options,
  selectedId,
  canEdit,
  placeholder,
  onSelect,
  onOptionsChange,
}: {
  kind: FieldKind;
  options: StatusBlockOption[];
  selectedId: string;
  canEdit: boolean;
  placeholder?: string;
  onSelect: (id: string) => void;
  onOptionsChange: (options: StatusBlockOption[]) => void;
}) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const [editingColorFor, setEditingColorFor] = useState<string | null>(null);

  const label = (key: string) =>
    kind === "status" ? t(`Status ${key}`) : t(`Category ${key}`);
  const selected = options.find((option) => option.id === selectedId) ?? null;

  const updateOption = (
    id: string,
    patch: Partial<Pick<StatusBlockOption, "label" | "color">>,
  ) => {
    // an emptied name would be dropped by the attribute normalizer, so the
    // option keeps its last readable label while the field is being retyped
    if (patch.label !== undefined && !patch.label.trim()) return;
    onOptionsChange(
      options.map((option) =>
        option.id === id ? { ...option, ...patch } : option,
      ),
    );
  };

  const removeOption = (id: string) =>
    onOptionsChange(options.filter((option) => option.id !== id));

  const addOption = () =>
    onOptionsChange([
      ...options,
      {
        id: generateNodeId(),
        label: t(kind === "status" ? "New status" : "New category"),
        color: DEFAULT_BLOCK_COLOR,
      },
    ]);

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="bottom-end"
      offset={6}
      withArrow
      shadow="md"
      withinPortal
      width={270}
    >
      <Popover.Target>
        <button
          type="button"
          className={classes.pill}
          data-field={kind}
          data-empty={!selected || undefined}
          data-readonly={!canEdit || undefined}
          aria-label={kind === "status" ? t("Set status") : t("Set category")}
          aria-expanded={opened}
          style={
            (selected
              ? {
                  "--pill-color": colorChip(selected.color),
                  "--pill-text": colorText(selected.color),
                }
              : undefined) as CSSProperties | undefined
          }
          onClick={() => canEdit && setOpened((open) => !open)}
        >
          <span className={classes.pillLabel}>
            {selected?.label ?? placeholder ?? t("Unassigned")}
          </span>
          {canEdit && (
            <IconChevronDown size={12} className={classes.pillChevron} />
          )}
        </button>
      </Popover.Target>

      <Popover.Dropdown>
        <Stack gap={2}>
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              className={classes.optionButton}
              aria-pressed={option.id === selectedId}
              onClick={() => {
                onSelect(option.id);
                setOpened(false);
              }}
            >
              <span
                className={classes.optionDot}
                style={{ backgroundColor: colorSoft(option.color) }}
              />
              <span className={classes.optionLabel}>{option.label}</span>
              {option.id === selectedId && <IconCheck size={13} />}
            </button>
          ))}
        </Stack>

        {canEdit && (
          <>
            <Divider my={8} label={label("options")} labelPosition="left" />

            <Stack gap={6}>
              {options.map((option) => (
                <div key={option.id} className={classes.optionGroup}>
                  <div className={classes.optionRow}>
                    <button
                      type="button"
                      className={classes.colorButton}
                      data-block-color
                      aria-label={label("color")}
                      aria-expanded={editingColorFor === option.id}
                      onClick={() =>
                        setEditingColorFor((current) =>
                          current === option.id ? null : option.id,
                        )
                      }
                    >
                      <span
                        className={classes.colorDot}
                        style={{ backgroundColor: colorVar(option.color) }}
                      />
                    </button>
                    <BlockField
                      value={option.label}
                      ariaLabel={label("name")}
                      onChange={(optionLabel) =>
                        updateOption(option.id, { label: optionLabel })
                      }
                      className={classes.optionInput}
                    />
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      disabled={options.length <= 1}
                      aria-label={
                        kind === "status"
                          ? t("Remove status")
                          : t("Remove category")
                      }
                      onClick={() => removeOption(option.id)}
                    >
                      <IconTrash size={13} />
                    </ActionIcon>
                  </div>
                  {editingColorFor === option.id && (
                    <InlineColorPalette
                      color={option.color}
                      onChange={(color) => {
                        updateOption(option.id, { color });
                        setEditingColorFor(null);
                      }}
                    />
                  )}
                </div>
              ))}
              <Button
                variant="subtle"
                color="gray"
                size="compact-xs"
                leftSection={<IconPlus size={13} />}
                disabled={options.length >= MAX_STATUS_BLOCK_OPTIONS}
                onClick={addOption}
              >
                {kind === "status" ? t("Add status") : t("Add category")}
              </Button>
            </Stack>
          </>
        )}
      </Popover.Dropdown>
    </Popover>
  );
}
