import { useState, type DragEvent } from "react";
import {
  NodeViewWrapper,
  useEditorState,
  type NodeViewProps,
} from "@tiptap/react";
import { ActionIcon, Button, Menu } from "@mantine/core";
import {
  IconArrowLeft,
  IconArrowRight,
  IconDots,
  IconGripVertical,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import {
  MAX_KANBAN_COLUMNS,
  generateNodeId,
  normalizeKanbanColumns,
  type KanbanCard,
  type KanbanColumn,
} from "@docmost/editor-ext";
import { BlockField } from "../blocks/block-field";
import classes from "./kanban.module.css";

type DragState = { columnId: string; cardId: string };

export default function KanbanView(props: NodeViewProps) {
  const { node, editor, updateAttributes, deleteNode } = props;
  const { t } = useTranslation();
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    columnId: string;
    index: number;
  } | null>(null);

  const columns = normalizeKanbanColumns(node.attrs.columns);

  const isEditable = useEditorState({
    editor,
    selector: (ctx) => ctx.editor?.isEditable ?? false,
  });

  const setColumns = (next: KanbanColumn[]) =>
    updateAttributes({ columns: normalizeKanbanColumns(next) });

  const mapColumn = (id: string, update: (column: KanbanColumn) => KanbanColumn) =>
    setColumns(
      columns.map((column) => (column.id === id ? update(column) : column)),
    );

  const addCard = (columnId: string) =>
    mapColumn(columnId, (column) => ({
      ...column,
      cards: [...column.cards, { id: generateNodeId(), text: t("New card") }],
    }));

  const updateCard = (
    columnId: string,
    cardId: string,
    text: string,
  ) =>
    mapColumn(columnId, (column) => ({
      ...column,
      cards: column.cards.map((card) =>
        card.id === cardId ? { ...card, text } : card,
      ),
    }));

  const removeCard = (columnId: string, cardId: string) =>
    mapColumn(columnId, (column) => ({
      ...column,
      cards: column.cards.filter((card) => card.id !== cardId),
    }));

  const addColumn = () =>
    setColumns([
      ...columns,
      { id: generateNodeId(), title: t("New list"), cards: [] },
    ]);

  const removeColumn = (columnId: string) =>
    setColumns(columns.filter((column) => column.id !== columnId));

  const moveColumn = (columnId: string, offset: number) => {
    const index = columns.findIndex((column) => column.id === columnId);
    const target = index + offset;
    if (index < 0 || target < 0 || target >= columns.length) return;
    const next = [...columns];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setColumns(next);
  };

  const moveCard = (
    fromColumnId: string,
    cardId: string,
    toColumnId: string,
    index: number,
  ) => {
    const source = columns.find((column) => column.id === fromColumnId);
    const card = source?.cards.find((item: KanbanCard) => item.id === cardId);
    if (!source || !card) return;

    const withoutCard = columns.map((column) =>
      column.id === fromColumnId
        ? { ...column, cards: column.cards.filter((item) => item.id !== cardId) }
        : column,
    );

    const bounded = Math.max(0, Math.min(index, 1000));
    setColumns(
      withoutCard.map((column) => {
        if (column.id !== toColumnId) return column;
        const next = [...column.cards];
        next.splice(Math.min(bounded, next.length), 0, card);
        return { ...column, cards: next };
      }),
    );
  };

  const handleCardDragStart = (
    event: DragEvent<HTMLDivElement>,
    columnId: string,
    cardId: string,
  ) => {
    event.stopPropagation();
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", cardId);
    setDrag({ columnId, cardId });
  };

  const finishDrag = () => {
    setDrag(null);
    setDropTarget(null);
  };

  return (
    <NodeViewWrapper className={classes.root} data-type="kanban">
      {isEditable && (
        <div className={classes.header} contentEditable={false}>
          <Button
            variant="subtle"
            color="gray"
            size="compact-xs"
            leftSection={<IconPlus size={13} />}
            disabled={columns.length >= MAX_KANBAN_COLUMNS}
            onClick={addColumn}
          >
            {t("Add list")}
          </Button>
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
        </div>
      )}

      <div className={classes.board} contentEditable={false}>
        {columns.map((column, columnIndex) => {
          const isDropColumn = dropTarget?.columnId === column.id;
          return (
            <div
              key={column.id}
              className={clsx(classes.column, {
                [classes.columnActive]: isDropColumn,
              })}
              onDragOver={(event) => {
                if (!drag) return;
                event.preventDefault();
                event.stopPropagation();
                setDropTarget({ columnId: column.id, index: column.cards.length });
              }}
              onDrop={(event) => {
                if (!drag) return;
                event.preventDefault();
                event.stopPropagation();
                moveCard(
                  drag.columnId,
                  drag.cardId,
                  column.id,
                  dropTarget?.columnId === column.id
                    ? dropTarget.index
                    : column.cards.length,
                );
                finishDrag();
              }}
            >
              <div className={classes.columnHeader}>
                <BlockField
                  value={column.title}
                  ariaLabel={t("List name")}
                  placeholder={t("List name")}
                  disabled={!isEditable}
                  className={classes.columnTitle}
                  onChange={(title) => mapColumn(column.id, (item) => ({ ...item, title }))}
                />
                {isEditable && (
                  <Menu position="bottom-end" withArrow shadow="md" withinPortal>
                    <Menu.Target>
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        aria-label={t("List actions")}
                        size="sm"
                        className={classes.columnActions}
                      >
                        <IconDots size={15} />
                      </ActionIcon>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Item
                        leftSection={<IconPlus size={14} />}
                        onClick={() => addCard(column.id)}
                      >
                        {t("Add card")}
                      </Menu.Item>
                      <Menu.Item
                        leftSection={<IconArrowLeft size={14} />}
                        disabled={columnIndex === 0}
                        onClick={() => moveColumn(column.id, -1)}
                      >
                        {t("Move list left")}
                      </Menu.Item>
                      <Menu.Item
                        leftSection={<IconArrowRight size={14} />}
                        disabled={columnIndex === columns.length - 1}
                        onClick={() => moveColumn(column.id, 1)}
                      >
                        {t("Move list right")}
                      </Menu.Item>
                      <Menu.Divider />
                      <Menu.Item
                        color="red"
                        leftSection={<IconTrash size={14} />}
                        disabled={columns.length <= 1}
                        onClick={() => removeColumn(column.id)}
                      >
                        {t("Delete list")}
                      </Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                )}
              </div>

              <div className={classes.cards}>
                {column.cards.length === 0 && (
                  <div className={classes.emptyHint}>{t("No cards")}</div>
                )}
                {column.cards.map((card, cardIndex) => (
                  <div key={card.id}>
                    {isDropColumn && dropTarget?.index === cardIndex && (
                      <div className={classes.cardPlaceholder} />
                    )}
                    <div
                      className={clsx(classes.card, {
                        [classes.cardDragging]: drag?.cardId === card.id,
                      })}
                      draggable={isEditable}
                      onDragStart={(event) =>
                        handleCardDragStart(event, column.id, card.id)
                      }
                      onDragEnd={finishDrag}
                      onDragOver={(event) => {
                        if (!drag) return;
                        event.preventDefault();
                        event.stopPropagation();
                        setDropTarget({ columnId: column.id, index: cardIndex });
                      }}
                      onDrop={(event) => {
                        if (!drag) return;
                        event.preventDefault();
                        event.stopPropagation();
                        moveCard(drag.columnId, drag.cardId, column.id, cardIndex);
                        finishDrag();
                      }}
                    >
                      {isEditable && (
                        <IconGripVertical
                          size={14}
                          aria-hidden="true"
                          style={{ cursor: "grab", flexShrink: 0 }}
                        />
                      )}
                      <BlockField
                        value={card.text}
                        ariaLabel={t("Card text")}
                        placeholder={t("Card text")}
                        disabled={!isEditable}
                        multiline
                        className={classes.cardText}
                        onChange={(text) => updateCard(column.id, card.id, text)}
                      />
                      {isEditable && (
                        <ActionIcon
                          variant="subtle"
                          color="gray"
                          className={classes.cardActions}
                          aria-label={t("Delete card")}
                          onClick={() => removeCard(column.id, card.id)}
                        >
                          <IconTrash size={13} />
                        </ActionIcon>
                      )}
                    </div>
                  </div>
                ))}
                {isDropColumn &&
                  dropTarget?.index === column.cards.length &&
                  column.cards.length > 0 && (
                    <div className={classes.cardPlaceholder} />
                  )}
              </div>

              {isEditable && (
                <Button
                  variant="subtle"
                  color="gray"
                  size="compact-xs"
                  justify="flex-start"
                  leftSection={<IconPlus size={13} />}
                  className={classes.addCard}
                  onClick={() => addCard(column.id)}
                >
                  {t("Add card")}
                </Button>
              )}
            </div>
          );
        })}

      </div>
    </NodeViewWrapper>
  );
}
