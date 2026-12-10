import { useSyncExternalStore } from "react";
import {
  normalizeStatusBoardFilters,
  type StatusBoardFilters,
} from "@docmost/editor-ext";

/**
 * Status board filters belong to the reader, not to the document: they live in
 * this process (persisted per board in localStorage) so two people can look at
 * the same board through different filters at the same time.
 */
const STORAGE_PREFIX = "selfdc:status-board-filters:";
const EMPTY: StatusBoardFilters = { categories: [], statuses: [] };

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
    if (!normalized.categories.length && !normalized.statuses.length) {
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
