import { Feature } from '../../common/features';

/**
 * Community edition license.
 *
 * SelfDC does not ship the proprietary Docmost EE server bundle. Instead of
 * disabling every paid capability, the community build re-implements a subset
 * of the paid features on the AGPL-3.0 core (see `docs/selfdc-local.md`) and
 * grants exactly those capabilities to every self-hosted workspace.
 *
 * Only add a feature here once its server-side implementation exists in this
 * repository. Adding a feature without an implementation unlocks UI that then
 * fails at request time, which is worse than keeping it gated.
 */
export const COMMUNITY_FEATURES: ReadonlySet<string> = new Set<string>([
  // Workspace / space policy switches (enforced by OSS services already).
  Feature.SECURITY_SETTINGS,
  Feature.SHARING_CONTROLS,
  Feature.EXPORT_CONTROLS,
  Feature.RETENTION,
  Feature.VIEWER_COMMENTS,
  Feature.PUBLIC_SPACE_APPEARANCE,
  // Templates are implemented by the OSS template module.
  Feature.TEMPLATES,
  // Audit trail: written by CommunityAuditService, read by core/audit.
  Feature.AUDIT_LOGS,
  // Personal spaces: core/personal-space + OSS space service.
  Feature.PERSONAL_SPACES,
  // API keys: core/api-key + JWT strategy validation.
  Feature.API_KEYS,
  // TOTP MFA: core/mfa + login transfer-token flow.
  Feature.MFA,
  // Page-level permissions: OSS page-access layer + page-permission endpoints.
  Feature.PAGE_PERMISSIONS,
  // Member/group access overview: core/access-overview.
  Feature.ACCESS_OVERVIEW,
  // MCP server: core/mcp (API key auth; OAuth enforcement stays EE).
  Feature.MCP,
]);

export const COMMUNITY_TIER = 'community';

export function communityHasFeature(feature: string): boolean {
  return COMMUNITY_FEATURES.has(feature);
}

export function getCommunityFeatures(): string[] {
  return [...COMMUNITY_FEATURES];
}

/**
 * Merge an upstream/EE feature list with the community feature list.
 */
export function mergeCommunityFeatures(features: Iterable<string>): string[] {
  const merged = new Set<string>(features);
  for (const feature of COMMUNITY_FEATURES) {
    merged.add(feature);
  }
  return [...merged];
}
