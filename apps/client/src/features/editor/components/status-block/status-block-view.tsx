import {
  NodeViewContent,
  NodeViewWrapper,
  useEditorState,
  type NodeViewProps,
} from "@tiptap/react";
import { ActionIcon, Group, Menu } from "@mantine/core";
import { IconDots, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { CSSProperties } from "react";
import clsx from "clsx";
import {
  getSelectedBlockOption,
  getSelectedStatusOption,
  normalizeCategoryOptions,
  normalizeStatusBlockOptions,
  statusBlockMatchesFilters,
} from "@docmost/editor-ext";
import { BlockField } from "../blocks/block-field";
import {
  colorEdge,
  colorHeading,
  colorRule,
  colorSoft,
  colorText,
  colorVar,
  colorWash,
} from "../blocks/colors";
import { useBoardFilters } from "../status-board/filter-store";
import { OptionPill } from "./option-pill";
import classes from "./status-block.module.css";

export default function StatusBlockView(props: NodeViewProps) {
  const { node, editor, getPos, updateAttributes, deleteNode } = props;
  const { t } = useTranslation();

  const statusOptions = normalizeStatusBlockOptions(node.attrs.options);
  const selected = getSelectedStatusOption({
    options: statusOptions,
    selectedId: node.attrs.selectedId,
  });

  const categoryOptions = normalizeCategoryOptions(node.attrs.categoryOptions);
  const category = getSelectedBlockOption(
    categoryOptions,
    node.attrs.categoryId ?? "",
  );

  const isEditable = useEditorState({
    editor,
    selector: (ctx) => ctx.editor?.isEditable ?? false,
  });

  // A reader looking at the page in view mode can still change a status; the
  // page-level write permission is what decides, not the editor's read mode.
  const pageWritable = Boolean(
    (editor.storage as unknown as Record<string, unknown>)?.pageWritable,
  );
  const canChangeValue = isEditable || pageWritable;

  // the filters belong to the reader, so the block decides for itself whether
  // the board around it is currently hiding it
  const boardId = useEditorState({
    editor,
    selector: (ctx) => {
      if (!ctx.editor) return null;
      const pos = getPos();
      if (typeof pos !== "number") return null;
      try {
        const parent = ctx.editor.state.doc.resolve(pos).parent;
        if (parent.type.name !== "statusBoard") return null;
        return (parent.attrs.id as string) || null;
      } catch {
        return null;
      }
    },
  });
  const filters = useBoardFilters(boardId ?? undefined);
  const hiddenByBoardFilter = boardId
    ? !statusBlockMatchesFilters(node, filters)
    : false;

  const setStatusOptions = (next: typeof statusOptions) => {
    const normalized = normalizeStatusBlockOptions(next);
    const stillSelected = normalized.some(
      (option) => option.id === node.attrs.selectedId,
    );
    updateAttributes({
      options: normalized,
      selectedId: stillSelected ? node.attrs.selectedId : normalized[0].id,
    });
  };

  const setCategoryOptions = (next: typeof categoryOptions) => {
    const normalized = normalizeCategoryOptions(next);
    const stillSelected = normalized.some(
      (option) => option.id === node.attrs.categoryId,
    );
    updateAttributes({
      categoryOptions: normalized,
      categoryId: stillSelected ? node.attrs.categoryId : "",
    });
  };

  const blockStyle = {
    "--status-block-color": colorVar(selected?.color),
    "--status-block-color-soft": colorSoft(selected?.color),
    "--status-block-color-text": colorText(selected?.color),
    // the block itself is painted in the status colour, not just its edge
    "--status-block-wash": colorWash(selected?.color),
    "--status-block-edge": colorEdge(selected?.color),
    "--status-block-rule": colorRule(selected?.color),
    "--status-block-heading": colorHeading(selected?.color),
  } as CSSProperties;

  return (
    <NodeViewWrapper
      className={clsx(classes.root, {
        [classes.hidden]: hiddenByBoardFilter,
      })}
      data-type="statusBlock"
      style={blockStyle}
    >
      <div className={classes.header} contentEditable={false}>
        <div className={classes.titleBlock}>
          {isEditable ? (
            <BlockField
              value={node.attrs.title ?? ""}
              ariaLabel={t("Status block title")}
              placeholder={t("Status block title")}
              className={classes.title}
              onChange={(title) => updateAttributes({ title })}
            />
          ) : (
            <h2 className={classes.titleStatic}>
              {node.attrs.title || t("Status block title")}
            </h2>
          )}
          {node.attrs.createdBy && (
            <div className={classes.meta}>
              {t("Creator: {{name}}", { name: node.attrs.createdBy })}
            </div>
          )}
        </div>

        <Group gap={6} wrap="nowrap" className={classes.actions}>
          <OptionPill
            kind="category"
            options={categoryOptions}
            selectedId={node.attrs.categoryId ?? ""}
            canEdit={canChangeValue}
            placeholder={t("Unassigned")}
            onSelect={(categoryId) => updateAttributes({ categoryId })}
            onOptionsChange={setCategoryOptions}
          />

          <OptionPill
            kind="status"
            options={statusOptions}
            selectedId={selected?.id ?? ""}
            canEdit={canChangeValue}
            onSelect={(selectedId) => updateAttributes({ selectedId })}
            onOptionsChange={setStatusOptions}
          />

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
        </Group>
      </div>

      <NodeViewContent className={classes.content} />
    </NodeViewWrapper>
  );
}
