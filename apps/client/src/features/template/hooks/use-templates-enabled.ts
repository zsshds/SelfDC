/**
 * Templates are part of this fork's own feature set (server module lives in
 * `apps/server/src/core/template`), so they are always available. The hook
 * keeps the call sites identical to the licensed capabilities next to them and
 * gives us one place to add a workspace-level switch later.
 */
export function useTemplatesEnabled(): boolean {
  return true;
}
