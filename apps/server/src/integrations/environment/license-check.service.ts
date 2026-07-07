import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { EnvironmentService } from './environment.service';
import { Feature } from '../../common/features';

/**
 * TAG self-hosted build: all Enterprise features are enabled unconditionally.
 *
 * The upstream Docmost EE gate resolved features from a license key via
 * `apps/server/src/ee/licence/*`, which does not ship in this fork. On a
 * self-hosted install that require() always threw, so every premium feature
 * (SSO, MFA, page permissions, audit logs, templates, retention, API keys,
 * comment resolution, verification, imports, etc.) was locked behind an
 * "Available with a paid license" upsell.
 *
 * TAG runs its own build, so we grant the full feature set. The cloud/Stripe
 * branches are preserved for completeness but are unused when CLOUD is unset.
 */

const ALL_FEATURES: string[] = Object.values(Feature);

@Injectable()
export class LicenseCheckService {
  constructor(
    private moduleRef: ModuleRef,
    private environmentService: EnvironmentService,
  ) {}

  isValidEELicense(licenseKey: string): boolean {
    if (this.environmentService.isCloud()) {
      return true;
    }

    // Self-hosted TAG build: always licensed.
    return true;
  }

  hasFeature(licenseKey: string, feature: string, plan?: string): boolean {
    if (this.environmentService.isCloud()) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { getFeaturesForCloudPlan } = require('../../ee/licence/feature-registry');
        return getFeaturesForCloudPlan(plan).has(feature);
      } catch {
        return false;
      }
    }

    // Self-hosted TAG build: every feature is enabled.
    return ALL_FEATURES.includes(feature);
  }

  getFeatures(licenseKey: string): string[] {
    // Self-hosted TAG build: full feature set.
    return [...ALL_FEATURES];
  }

  resolveFeatures(licenseKey: string, plan: string): string[] {
    if (this.environmentService.isCloud()) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { getFeaturesForCloudPlan } = require('../../ee/licence/feature-registry');
        return [...getFeaturesForCloudPlan(plan)];
      } catch {
        return [];
      }
    }

    return this.getFeatures(licenseKey);
  }

  resolveTier(licenseKey: string, plan: string): string {
    if (this.environmentService.isCloud()) {
      return plan ?? 'standard';
    }

    // Self-hosted TAG build: highest tier.
    return 'enterprise';
  }
}
