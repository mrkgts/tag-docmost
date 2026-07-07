import { ConfigService } from '@nestjs/config';
import { FeatureFlagsService } from './feature-flags.service';
import { Feature } from '../../common/features';

function makeService(disabledFeatures?: string): FeatureFlagsService {
  const config = {
    get: (key: string, def?: string) =>
      key === 'DISABLED_FEATURES' ? (disabledFeatures ?? def) : def,
  } as unknown as ConfigService;
  return new FeatureFlagsService(config);
}

describe('FeatureFlagsService', () => {
  it('enables every known feature by default (self-hosted)', () => {
    const service = makeService();
    const all = Object.values(Feature);
    expect(service.enabledFeatures().sort()).toEqual([...all].sort());
    expect(all.every((f) => service.isEnabled(f))).toBe(true);
    expect(service.tier()).toBe('enterprise');
  });

  it('disables features listed in DISABLED_FEATURES', () => {
    const service = makeService(`${Feature.SCIM}, ${Feature.PDF_EXPORT}`);
    expect(service.isEnabled(Feature.SCIM)).toBe(false);
    expect(service.isEnabled(Feature.PDF_EXPORT)).toBe(false);
    expect(service.isEnabled(Feature.MFA)).toBe(true);
    expect(service.enabledFeatures()).not.toContain(Feature.SCIM);
  });

  it('reports unknown features as disabled', () => {
    const service = makeService();
    expect(service.isEnabled('totally:made-up')).toBe(false);
  });

  it('fails loud on an unknown key in DISABLED_FEATURES', () => {
    expect(() => makeService('mfa, not-a-real-feature')).toThrow(
      /unknown feature key/i,
    );
  });
});
