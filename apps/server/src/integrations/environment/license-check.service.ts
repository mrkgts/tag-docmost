import { Injectable } from '@nestjs/common';
import { FeatureFlagsService } from './feature-flags.service';

/**
 * Feature entitlement check for the self-hosted TAG build.
 *
 * Historically this resolved features from an EE license key by dynamically
 * require()-ing `apps/server/src/ee/licence/*` (absent in this fork) and, in
 * cloud mode, from a Stripe billing plan. Both paths are gone: entitlements
 * now come from the explicit, typed {@link FeatureFlagsService}. The public
 * shape is preserved so existing callers (space/workspace/share) are unchanged.
 */
@Injectable()
export class LicenseCheckService {
  constructor(private readonly featureFlags: FeatureFlagsService) {}

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  isValidEELicense(_licenseKey?: string): boolean {
    // Self-hosted TAG build is always licensed.
    return true;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  hasFeature(_licenseKey: string, feature: string, _plan?: string): boolean {
    return this.featureFlags.isEnabled(feature);
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  getFeatures(_licenseKey?: string): string[] {
    return this.featureFlags.enabledFeatures();
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  resolveFeatures(_licenseKey?: string, _plan?: string): string[] {
    return this.featureFlags.enabledFeatures();
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  resolveTier(_licenseKey?: string, _plan?: string): string {
    return this.featureFlags.tier();
  }
}
