import {
  NodeViewContent,
  NodeViewWrapper,
  useEditorState,
  type NodeViewProps,
} from "@tiptap/react";
import { ActionIcon, Divider, Group, Menu } from "@mantine/core";
import { IconDots, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { CSSProperties } from "react";
import {
  getSelectedBlockOption,
  getSelectedStatusOption,
  normalizeCategoryOptions,
  normalizeStatusBlockOptions,
} from "@docmost/editor-ext";
import { BlockField } from "../blocks/block-field";
import { colorLightVar, colorTextVar, colorVar } from "../blocks/colors";
import { OptionPill } from "./option-pill";
import classes from "./status-block.module.css";

export default function StatusBlockView(props: NodeViewProps) {
  const { node, editor, updateAttributes, deleteNode } = props;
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
    "--status-block-color": colorVar(selected?.color ?? "gray"),
    "--status-block-color-soft": colorLightVar(selected?.color ?? "gray"),
    "--status-block-color-text": colorTextVar(selected?.color ?? "gray"),
  } as CSSProperties;

  return (
    <NodeViewWrapper
      className={classes.root}
      data-type="statusBlock"
      style={blockStyle}
    >
      <div className={classes.header} contentEditable={false}>
        <div className={classes.titleBlock}>
          <BlockField
            value={node.attrs.title ?? ""}
            ariaLabel={t("Status block title")}
            placeholder={t("Status block title")}
            disabled={!isEditable}
            className={classes.title}
            size="sm"
            onChange={(title) => updateAttributes({ title })}
          />
          {node.attrs.createdBy && (
            <div className={classes.meta}>
              {t("Creator: {{name}}", { name: node.attrs.createdBy })}
            </div>
          )}
        </div>

        <Group gap={4} wrap="nowrap">
          <OptionPill
            kind="category"
            options={categoryOptions}
            selectedId={node.attrs.categoryId ?? ""}
            isEditable={isEditable}
            placeholder={t("Unassigned")}
            onSelect={(categoryId) => updateAttributes({ categoryId })}
            onOptionsChange={setCategoryOptions}
          />

          <OptionPill
            kind="status"
            options={statusOptions}
            selectedId={selected?.id ?? ""}
            isEditable={isEditable}
            onSelect={(selectedId) => updateAttributes({ selectedId })}
            onOptionsChange={setStatusOptions}
          />

          {isEditable && (
            <Menu position="bottom-end" withArrow shadow="md" withinPortal>
              <Menu.Target>
                <ActionIcon
                  variant="subtle"
                  color="gray"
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

      <Divider mb={6} />
      <NodeViewContent className={classes.content} />
    </NodeViewWrapper>
  );
}
