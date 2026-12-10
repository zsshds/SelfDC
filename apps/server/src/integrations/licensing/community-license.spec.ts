import {
  COMMUNITY_FEATURES,
  COMMUNITY_TIER,
  communityHasFeature,
  getCommunityFeatures,
  mergeCommunityFeatures,
} from './community-license';
import { Feature } from '../../common/features';

describe('community license', () => {
  it('grants the re-implemented self-hosted features', () => {
    for (const feature of [
      Feature.AUDIT_LOGS,
      Feature.API_KEYS,
      Feature.MFA,
      Feature.PERSONAL_SPACES,
      Feature.PAGE_PERMISSIONS,
      Feature.ACCESS_OVERVIEW,
      Feature.SECURITY_SETTINGS,
      Feature.TEMPLATES,
    ]) {
      expect(communityHasFeature(feature)).toBe(true);
    }
  });

  it('does not grant features that still need the EE bundle', () => {
    for (const feature of [
      Feature.BASES,
      Feature.AI,
      Feature.SCIM,
      Feature.SSO_CUSTOM,
      Feature.ATTACHMENT_INDEXING,
      Feature.CONFLUENCE_IMPORT,
    ]) {
      expect(communityHasFeature(feature)).toBe(false);
    }
  });

  it('merges community features into an EE feature list without duplicates', () => {
    const merged = mergeCommunityFeatures([Feature.AUDIT_LOGS, 'enterprise:only']);
    expect(merged).toContain('enterprise:only');
    expect(merged).toContain(Feature.AUDIT_LOGS);
    expect(merged.filter((feature) => feature === Feature.AUDIT_LOGS)).toHaveLength(1);
    expect(merged).toHaveLength(COMMUNITY_FEATURES.size + 1);
  });

  it('exposes a stable tier name and feature snapshot', () => {
    expect(COMMUNITY_TIER).toBe('community');
    expect(getCommunityFeatures().sort()).toEqual([...COMMUNITY_FEATURES].sort());
  });
});
