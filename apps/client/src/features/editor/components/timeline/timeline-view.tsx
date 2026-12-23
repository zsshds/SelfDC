import { useMemo } from "react";
import {
  NodeViewWrapper,
  useEditorState,
  type NodeViewProps,
} from "@tiptap/react";
import { ActionIcon, Button, Menu, TextInput, Tooltip } from "@mantine/core";
import { IconDots, IconPlus, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import i18n from "@/i18n.ts";
import {
  addDays,
  generateNodeId,
  isDateString,
  normalizeTimelineRows,
  toDateString,
  type TimelineRow,
} from "@docmost/editor-ext";
import { BlockField } from "../blocks/block-field";
import { BlockColorMenu } from "../blocks/block-color-menu";
import { colorVar } from "../blocks/colors";
import classes from "./timeline.module.css";

const DAY = 24 * 60 * 60 * 1000;

type Domain = { start: number; end: number } | null;

function computeDomain(rows: TimelineRow[]): Domain {
  const starts: number[] = [];
  const ends: number[] = [];
  for (const row of rows) {
    const start = Date.parse(row.start);
    const end = Date.parse(row.end);
    if (!Number.isNaN(start)) starts.push(start);
    if (!Number.isNaN(end)) ends.push(end);
  }
  if (!starts.length || !ends.length) return null;

  const start = Math.min(...starts);
  // the bar covers the whole end day, so the domain stops after it
  const end = Math.max(Math.max(...ends) + DAY, start + DAY);
  return { start, end };
}

export default function TimelineView(props: NodeViewProps) {
  const { node, editor, updateAttributes, deleteNode } = props;
  const { t } = useTranslation();
  const rows = normalizeTimelineRows(node.attrs.rows);
  const today = toDateString(new Date());

  const isEditable = useEditorState({
    editor,
    selector: (ctx) => ctx.editor?.isEditable ?? false,
  });

  const domain = useMemo(() => computeDomain(rows), [rows]);

  const locale = i18n.resolvedLanguage || "en-US";
  const formatDay = (value: string | number) => {
    const date = typeof value === "number" ? new Date(value) : new Date(`${value}T00:00:00`);
    return new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(date);
  };
  const rangeLabel = domain
    ? `${formatDay(domain.start)} – ${formatDay(domain.end - DAY)}`
    : t("No date range");

  const setRows = (next: TimelineRow[]) =>
    updateAttributes({ rows: normalizeTimelineRows(next) });

  const addRow = () =>
    setRows([
      ...rows,
      {
        id: generateNodeId(),
        label: t("New item"),
        start: today,
        end: addDays(today, 7),
        color: "#7e96b8",
      },
    ]);

  const updateRow = (id: string, patch: Partial<TimelineRow>) =>
    setRows(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const removeRow = (id: string) =>
    setRows(rows.filter((row) => row.id !== id));

  const position = (row: TimelineRow) => {
    if (!domain) return null;
    const start = Date.parse(row.start);
    const end = Date.parse(row.end) + DAY;
    const span = domain.end - domain.start;
    const left = ((start - domain.start) / span) * 100;
    const width = ((end - start) / span) * 100;
    return {
      left: `${Math.max(0, Math.min(100, left))}%`,
      width: `${Math.max(0.5, Math.min(100 - left, width))}%`,
    };
  };

  const todayMarker = (() => {
    if (!domain) return null;
    const value = Date.parse(today);
    if (value < domain.start || value > domain.end) return null;
    const left = ((value - domain.start) / (domain.end - domain.start)) * 100;
    return `${left}%`;
  })();

  return (
    <NodeViewWrapper className={classes.root} data-type="timeline">
      <div contentEditable={false}>
        <div className={classes.header}>
          <span className={classes.range}>{rangeLabel}</span>
          {isEditable && (
            <Menu position="bottom-end" withArrow shadow="md" withinPortal>
              <Menu.Target>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  aria-label={t("Block actions")}
                  size="sm"
                  className={classes.moreButton}
                >
                  <IconDots size={15} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item
                  color="red"
                  leftSection={<IconTrash size={14} />}
                  onClick={() => deleteNode()}
                >
                  {t("Delete block")}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          )}
        </div>

        {rows.length === 0 && (
          <div className={classes.emptyHint}>{t("No timeline items")}</div>
        )}

        {rows.length > 0 && (
          <div className={classes.body}>
            {rows.map((row) => (
              <div key={row.id} className={classes.row}>
                <div className={classes.controls}>
                  <BlockColorMenu
                    color={row.color}
                    onChange={(color) => updateRow(row.id, { color })}
                    disabled={!isEditable}
                    label={t("Bar color")}
                    size={16}
                  />
                  <BlockField
                    value={row.label}
                    ariaLabel={t("Item name")}
                    placeholder={t("Item name")}
                    disabled={!isEditable}
                    className={classes.label}
                    onChange={(label) => updateRow(row.id, { label })}
                  />
                  <Tooltip label={t("Start date")} withArrow>
                    <TextInput
                      type="date"
                      variant="unstyled"
                      styles={{
                        input: {
                          height: 24,
                          minHeight: 24,
                          padding: "0 4px",
                          fontSize: 12,
                          color: "var(--mantine-color-dimmed)",
                          fontVariantNumeric: "tabular-nums",
                        },
                      }}
                      className={classes.dateInput}
                      aria-label={t("Start date")}
                      value={row.start}
                      disabled={!isEditable}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        // a cleared date field keeps the previous day instead
                        // of dropping the row
                        if (isDateString(value))
                          updateRow(row.id, { start: value });
                      }}
                    />
                  </Tooltip>
                  <span className={classes.separator}>–</span>
                  <Tooltip label={t("End date")} withArrow>
                    <TextInput
                      type="date"
                      variant="unstyled"
                      styles={{
                        input: {
                          height: 24,
                          minHeight: 24,
                          padding: "0 4px",
                          fontSize: 12,
                          color: "var(--mantine-color-dimmed)",
                          fontVariantNumeric: "tabular-nums",
                        },
                      }}
                      className={classes.dateInput}
                      aria-label={t("End date")}
                      value={row.end}
                      disabled={!isEditable}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        if (isDateString(value)) updateRow(row.id, { end: value });
                      }}
                    />
                  </Tooltip>
                  {isEditable && (
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      aria-label={t("Delete item")}
                      onClick={() => removeRow(row.id)}
                    >
                      <IconTrash size={14} />
                    </ActionIcon>
                  )}
                </div>

                <div className={classes.chart}>
                  <div
                    className={classes.bar}
                    style={{
                      ...(position(row) ?? {}),
                      "--bar-color": colorVar(row.color),
                    } as React.CSSProperties}
                  />
                  {todayMarker && (
                    <div className={classes.today} style={{ left: todayMarker }} />
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {isEditable && (
          <Button
            variant="subtle"
            color="gray"
            size="compact-xs"
            leftSection={<IconPlus size={13} />}
            mt={6}
            onClick={addRow}
          >
            {t("Add item")}
          </Button>
        )}
      </div>
    </NodeViewWrapper>
  );
}
