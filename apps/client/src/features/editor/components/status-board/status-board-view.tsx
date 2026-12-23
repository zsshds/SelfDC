import { useEffect, useRef, useState } from "react";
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
  IconSearch,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  activeStatusBoardFilters,
  collectStatusBoardOptions,
  computePinTop,
  countVisibleStatusBlocks,
  EDITOR_PIN_OFFSET_VAR,
  EMPTY_STATUS_BOARD_FILTERS,
  hasActiveStatusBoardFilters,
  normalizeStatusBoardFilters,
  pinOffsetWatcher,
  statusBlockMatchesFilters,
  type StatusBoardFilters,
  type StatusBlockOption,
} from "@docmost/editor-ext";
import { BlockField } from "../blocks/block-field";
import { colorSoft } from "../blocks/colors";
import { buildStatusBlockAttrs } from "../status-block/defaults";
import { setBoardFilters, setBoardQuery, useBoardFilters } from "./filter-store";
import classes from "./status-board.module.css";

type FilterKind = Exclude<keyof StatusBoardFilters, "query">;

/**
 * Bottom edge of the fixed surfaces above the editor (app header, page header,
 * formatting toolbar), i.e. the line the toolbar pins itself to.
 *
 * The resolved inset of the pinned header is the source of truth: it goes
 * through `calc()` chains and scoped overrides (the docs layout sets the var on
 * its own root). `pinOffsetWatcher` publishes the measured value for the CSS;
 * `computePinTop` is what is left for the first frame.
 */
function pinnedTop(el: HTMLElement | null = null): number {
  if (el) {
    const resolved = parseFloat(getComputedStyle(el).top);
    if (Number.isFinite(resolved)) return resolved;
  }
  const published = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(
      EDITOR_PIN_OFFSET_VAR,
    ),
  );
  return Number.isFinite(published) && published > 0
    ? published
    : computePinTop();
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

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
    setBoardFilters(boardId, EMPTY_STATUS_BOARD_FILTERS);

  // Keep the pin offset published while a board is mounted: the toolbar pins
  // itself to it, so it must clear whatever fixed band sits above the editor
  // (which is not always the same 90px — announcements and the formatting
  // toolbar move it). The base embed and the table header-pin do the same.
  useEffect(() => {
    pinOffsetWatcher.acquire();
    return () => pinOffsetWatcher.release();
  }, []);

  // the toolbar floats with the board: a sentinel above it tells us when the
  // header is pinned, so it can take a shadow
  const sentinelRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const pin = Math.round(pinnedTop(headerRef.current));
    const observer = new IntersectionObserver(
      ([entry]) => setStuck(entry.boundingClientRect.top < pin),
      { rootMargin: `-${pin}px 0px 0px 0px`, threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  // A new block lands at the bottom of the board, which on a long board is off
  // screen; bring it under the pinned toolbar instead of leaving the reader at
  // the top wondering whether anything was added.
  const scrollToBlock = (pos: number, attempt = 0, settle = 0) => {
    if (editor.isDestroyed) return;
    const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
    const rect = dom instanceof HTMLElement ? dom.getBoundingClientRect() : null;
    if (!rect || rect.height === 0) {
      // the node view draws on a later frame; give it a few
      if (attempt < 10) {
        window.setTimeout(() => scrollToBlock(pos, attempt + 1, settle), 40);
      }
      return;
    }

    const clearance =
      pinnedTop(headerRef.current) + (headerRef.current?.offsetHeight ?? 0) + 8;
    window.scrollTo({
      top: Math.max(0, window.scrollY + rect.top - clearance),
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });

    // images and fonts inside the card settle after the first frame and move
    // the target, so correct once the layout has quieted down
    if (settle > 0) {
      window.setTimeout(() => scrollToBlock(pos, 0, settle - 1), 260);
    }
  };

  const addStatusBlock = () => {
    const pos = getPos();
    if (typeof pos !== "number") return;
    const board = editor.state.doc.nodeAt(pos);
    if (!board) return;

    const insertPos = pos + board.nodeSize - 1;
    editor.commands.insertContentAt(insertPos, {
      type: "statusBlock",
      attrs: buildStatusBlockAttrs(),
      content: [{ type: "paragraph" }],
    });

    // a fresh block starts unassigned and not started, so an active status or
    // category filter would hide the very block that was just created
    const added = editor.state.doc.nodeAt(insertPos);
    if (added && !statusBlockMatchesFilters(added, active)) {
      clearAllFilters();
    }

    // the node view draws a frame or two later, so `scrollToBlock` retries until
    // the new block has a box, then corrects itself once the card settles
    scrollToBlock(insertPos, 0, 2);
  };

  return (
    <NodeViewWrapper className={classes.root} data-type="statusBoard">
      <div ref={sentinelRef} className={classes.sentinel} aria-hidden />
      <div
        ref={headerRef}
        className={classes.header}
        contentEditable={false}
        data-stuck={stuck || undefined}
      >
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
          <div className={classes.search} data-active={active.query || undefined}>
            <IconSearch size={13} className={classes.searchIcon} />
            <input
              type="text"
              className={classes.searchInput}
              value={active.query}
              placeholder={t("Search titles")}
              aria-label={t("Search block titles")}
              onChange={(event) => setBoardQuery(boardId, event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setBoardQuery(boardId, "");
                }
              }}
            />
            {active.query && (
              <button
                type="button"
                className={classes.searchClear}
                aria-label={t("Clear search")}
                onClick={() => setBoardQuery(boardId, "")}
              >
                <IconX size={12} />
              </button>
            )}
          </div>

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
