import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Feature, FeatureKey } from '../../common/features';

/**
 * Typed, fail-loud feature flags for the self-hosted TAG build.
 *
 * Replaces the previous EE entitlement mechanism, which resolved features by
 * dynamically `require()`-ing `apps/server/src/ee/licence/*` — a folder that
 * does not ship in this fork. That require() silently threw and the catch
 * returned an empty feature set, which is why every premium feature appeared
 * locked. This module makes the feature set explicit and deterministic:
 *
 *   - Self-hosted default: every feature is ON.
 *   - Operators may turn specific features OFF via the `DISABLED_FEATURES`
 *     env var (comma-separated feature keys, e.g. "scim,export:pdf").
 *   - Unknown keys in DISABLED_FEATURES throw at startup (fail loud) instead
 *     of being silently ignored.
 *
 * There is no dynamic require and no license-key parsing.
 */

const ALL_FEATURES: FeatureKey[] = Object.values(Feature);

@Injectable()
export class FeatureFlagsService {
  private readonly logger = new Logger(FeatureFlagsService.name);
  private readonly disabled: ReadonlySet<string>;

  constructor(private readonly configService: ConfigService) {
    this.disabled = this.parseDisabledFeatures();
    if (this.disabled.size > 0) {
      this.logger.log(
        `Disabled features (via DISABLED_FEATURES): ${[...this.disabled].join(', ')}`,
      );
    }
  }

  /** Whether a given feature key is enabled for this deployment. */
  isEnabled(feature: string): boolean {
    return this.isKnown(feature) && !this.disabled.has(feature);
  }

  /** The full list of enabled feature keys (source of truth for entitlements). */
  enabledFeatures(): FeatureKey[] {
    return ALL_FEATURES.filter((f) => !this.disabled.has(f));
  }

  /** Self-hosted TAG build always reports the top tier. */
  tier(): string {
    return 'enterprise';
  }

  private isKnown(feature: string): feature is FeatureKey {
    return (ALL_FEATURES as string[]).includes(feature);
  }

  private parseDisabledFeatures(): ReadonlySet<string> {
    const raw = this.configService.get<string>('DISABLED_FEATURES', '') ?? '';
    const keys = raw
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);

    const unknown = keys.filter((k) => !this.isKnown(k));
    if (unknown.length > 0) {
      throw new Error(
        `DISABLED_FEATURES contains unknown feature key(s): ${unknown.join(', ')}. ` +
          `Valid keys are: ${ALL_FEATURES.join(', ')}`,
      );
    }

    return new Set(keys);
  }
}
