export const BANNER_OPERATOR_ROLES = ["reportModerator", "seniorModerator", "systemAdmin"] as const;
export const BANNER_END_ROLES = ["seniorModerator", "systemAdmin"] as const;

type BannerClaims = Record<string, unknown> | undefined;

export const hasAnyBannerRole = (user: BannerClaims, roles: readonly string[]): boolean =>
  !!user && roles.some((role) => user[role] === true);

// Approval intentionally depends only on an authenticated banner-operator role.
// The creator may approve their own submitted banner; audit logging remains mandatory.
export const canApproveBanner = (user: BannerClaims, _createdBy?: string): boolean =>
  hasAnyBannerRole(user, BANNER_OPERATOR_ROLES);
