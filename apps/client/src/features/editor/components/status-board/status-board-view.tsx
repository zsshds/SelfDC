import { useEffect } from "react";
import {
  NodeViewContent,
  NodeViewWrapper,
  useEditorState,
  type NodeViewProps,
} from "@tiptap/react";
import { ActionIcon, Button, Group, Menu, Tooltip } from "@mantine/core";
import {
  IconCheck,
  IconChevronDown,
  IconDots,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  activeStatusBoardFilters,
  collectStatusBoardOptions,
  countVisibleStatusBlocks,
  hasActiveStatusBoardFilters,
  normalizeStatusBoardFilters,
  type StatusBoardFilters,
  type StatusBlockOption,
} from "@docmost/editor-ext";
import { BlockField } from "../blocks/block-field";
import { colorSoft } from "../blocks/colors";
import { buildStatusBlockAttrs } from "../status-block/defaults";
import { setBoardFilters, useBoardFilters } from "./filter-store";
import classes from "./status-board.module.css";

type FilterKind = keyof StatusBoardFilters;

function FilterMenu({
  kind,
  label,
  options,
  selected,
  onToggle,
  onClear,
}: {
  kind: FilterKind;
  label: string;
  options: StatusBlockOption[];
  selected: string[];
  onToggle: (id: string) => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Menu
      position="bottom-end"
      offset={6}
      withArrow
      shadow="md"
      withinPortal
      closeOnItemClick={false}
    >
      <Menu.Target>
        <button
          type="button"
          className={classes.filter}
          data-filter-kind={kind}
          data-active={selected.length > 0 || undefined}
          disabled={options.length === 0}
          aria-label={label}
        >
          <span>{label}</span>
          {selected.length > 0 && (
            <span className={classes.filterCount}>{selected.length}</span>
          )}
          <IconChevronDown size={12} className={classes.filterChevron} />
        </button>
      </Menu.Target>
      <Menu.Dropdown>
        {options.map((option) => (
          <Menu.Item
            key={option.id}
            leftSection={
              <span
                className={classes.filterDot}
                style={{ backgroundColor: colorSoft(option.color) }}
              />
            }
            rightSection={
              selected.includes(option.id) ? <IconCheck size={13} /> : undefined
            }
            onClick={() => onToggle(option.id)}
          >
            {option.label}
          </Menu.Item>
        ))}
        {selected.length > 0 && (
          <>
            <Menu.Divider />
            <Menu.Item onClick={onClear}>{t("Clear filters")}</Menu.Item>
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}

export default function StatusBoardView(props: NodeViewProps) {
  const { node, editor, getPos, updateAttributes, deleteNode } = props;
  const { t } = useTranslation();

  const isEditable = useEditorState({
    editor,
    selector: (ctx) => ctx.editor?.isEditable ?? false,
  });

  const boardId = (node.attrs.id as string) || undefined;
  const options = collectStatusBoardOptions(node);
  // filters are the reader's own: they are not written to the document, so a
  // reader in view mode can filter too
  const stored = useBoardFilters(boardId);
  const active = activeStatusBoardFilters(stored, options);
  const filtering = hasActiveStatusBoardFilters(active);
  const { visible, total } = countVisibleStatusBlocks(node, active);

  // drop filters whose option no longer exists, so they cannot hide everything
  useEffect(() => {
    if (!boardId) return;
    if (
      active.categories.length !== stored.categories.length ||
      active.statuses.length !== stored.statuses.length
    ) {
      setBoardFilters(boardId, active);
    }
  }, [active, stored, boardId]);

  const toggleFilter = (kind: FilterKind, id: string) => {
    const current = active[kind];
    setBoardFilters(
      boardId,
      normalizeStatusBoardFilters({
        ...active,
        [kind]: current.includes(id)
          ? current.filter((value) => value !== id)
          : [...current, id],
      }),
    );
  };

  const clearFilter = (kind: FilterKind) =>
    setBoardFilters(boardId, { ...active, [kind]: [] });

  const clearAllFilters = () =>
    setBoardFilters(boardId, { categories: [], statuses: [] });

  const addStatusBlock = () => {
    const pos = getPos();
    if (typeof pos !== "number") return;
    editor.commands.insertContentAt(pos + node.nodeSize - 1, {
      type: "statusBlock",
      attrs: buildStatusBlockAttrs(),
      content: [{ type: "paragraph" }],
    });
  };

  return (
    <NodeViewWrapper className={classes.root} data-type="statusBoard">
      <div className={classes.header} contentEditable={false}>
        <div className={classes.titleBlock}>
          {isEditable ? (
            <BlockField
              value={node.attrs.title ?? ""}
              ariaLabel={t("Status board title")}
              placeholder={t("Status board title")}
              className={classes.title}
              onChange={(title) => updateAttributes({ title })}
            />
          ) : (
            <h1 className={classes.titleStatic}>
              {node.attrs.title || t("Status board title")}
            </h1>
          )}
          {total > 0 && (
            <div className={classes.meta}>
              {filtering
                ? t("{{visible}} of {{total}} shown", { visible, total })
                : t("{{count}} blocks", { count: total })}
            </div>
          )}
        </div>

        <Group gap={6} wrap="nowrap" className={classes.controls}>
          {total > 0 && (
            <span className={classes.filterHint}>{t("Filter")}</span>
          )}
          <FilterMenu
            kind="categories"
            label={t("Category")}
            options={options.categories}
            selected={active.categories}
            onToggle={(id) => toggleFilter("categories", id)}
            onClear={() => clearFilter("categories")}
          />
          <FilterMenu
            kind="statuses"
            label={t("Status")}
            options={options.statuses}
            selected={active.statuses}
            onToggle={(id) => toggleFilter("statuses", id)}
            onClear={() => clearFilter("statuses")}
          />

          {isEditable && (
            <Tooltip label={t("Add status block")} withArrow>
              <ActionIcon
                variant="subtle"
                color="gray"
                size="sm"
                aria-label={t("Add status block")}
                data-add-status-block
                onClick={addStatusBlock}
              >
                <IconPlus size={16} />
              </ActionIcon>
            </Tooltip>
          )}

          {isEditable && (
            <Menu position="bottom-end" withArrow shadow="md" withinPortal>
              <Menu.Target>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  className={classes.moreButton}
                  aria-label={t("Block actions")}
                >
                  <IconDots size={16} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                {filtering && (
                  <>
                    <Menu.Item onClick={clearAllFilters}>
                      {t("Clear filters")}
                    </Menu.Item>
                    <Menu.Divider />
                  </>
                )}
                <Menu.Item
                  color="red"
                  leftSection={<IconTrash size={14} />}
                  onClick={() => deleteNode()}
                >
                  {t("Delete board")}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          )}
        </Group>
      </div>

      <NodeViewContent className={classes.blocks} />

      {total === 0 && (
        <div className={classes.empty} contentEditable={false}>
          <span>{t("No status blocks yet")}</span>
          {isEditable && (
            <Button
              variant="subtle"
              color="gray"
              size="compact-xs"
              leftSection={<IconPlus size={13} />}
              data-add-status-block
              onClick={addStatusBlock}
            >
              {t("Add status block")}
            </Button>
          )}
        </div>
      )}

      {total > 0 && filtering && visible === 0 && (
        <div className={classes.empty} contentEditable={false}>
          <span>{t("No status blocks match these filters")}</span>
          <Button
            variant="subtle"
            color="gray"
            size="compact-xs"
            onClick={clearAllFilters}
          >
            {t("Clear filters")}
          </Button>
        </div>
      )}
    </NodeViewWrapper>
  );
}
