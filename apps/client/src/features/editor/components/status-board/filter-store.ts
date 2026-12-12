import { useSyncExternalStore } from "react";
import {
  EMPTY_STATUS_BOARD_FILTERS,
  normalizeStatusBoardFilters,
  type StatusBoardFilters,
} from "@docmost/editor-ext";

/**
 * Status board filters belong to the reader, not to the document: they live in
 * this process (persisted per board in localStorage) so two people can look at
 * the same board through different filters at the same time.
 */
const STORAGE_PREFIX = "selfdc:status-board-filters:";
const EMPTY: StatusBoardFilters = EMPTY_STATUS_BOARD_FILTERS;

const cache = new Map<string, StatusBoardFilters>();
const listeners = new Set<() => void>();

const read = (boardId: string): StatusBoardFilters => {
  const cached = cache.get(boardId);
  if (cached) return cached;

  let filters = EMPTY;
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + boardId);
    if (raw) filters = normalizeStatusBoardFilters(JSON.parse(raw));
  } catch {
    filters = EMPTY;
  }
  cache.set(boardId, filters);
  return filters;
};

export function getBoardFilters(
  boardId: string | undefined,
): StatusBoardFilters {
  return boardId ? read(boardId) : EMPTY;
}

export function setBoardFilters(
  boardId: string | undefined,
  filters: StatusBoardFilters,
) {
  if (!boardId) return;
  const normalized = normalizeStatusBoardFilters(filters);
  if (
    JSON.stringify(normalized) === JSON.stringify(getBoardFilters(boardId))
  ) {
    return;
  }

  cache.set(boardId, normalized);
  try {
    if (
      !normalized.categories.length &&
      !normalized.statuses.length &&
      !normalized.query.trim()
    ) {
      localStorage.removeItem(STORAGE_PREFIX + boardId);
    } else {
      localStorage.setItem(
        STORAGE_PREFIX + boardId,
        JSON.stringify(normalized),
      );
    }
  } catch {
    // a reader with storage disabled still gets the filters for this session
  }
  listeners.forEach((listener) => listener());
}

/** The keyword half of the filters, set on its own from the search field. */
export function setBoardQuery(boardId: string | undefined, query: string) {
  if (!boardId) return;
  setBoardFilters(boardId, { ...getBoardFilters(boardId), query });
}

export function useBoardFilters(
  boardId: string | undefined,
): StatusBoardFilters {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => getBoardFilters(boardId),
    () => EMPTY,
  );
}
