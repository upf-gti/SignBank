import { seedSkipReason, usesKnownSeedPasswords } from './seed-guard';

describe('seedSkipReason', () => {
  it('seeds an empty development database', () => {
    expect(seedSkipReason({ nodeEnv: 'development', allowDestructiveSeed: undefined, existingUsers: 0 })).toBeNull();
  });

  it('keeps existing data on restart', () => {
    expect(seedSkipReason({ nodeEnv: 'test', allowDestructiveSeed: undefined, existingUsers: 3 })).toMatch(/already has data/);
  });

  it('never seeds production without the explicit flag, even when empty', () => {
    expect(seedSkipReason({ nodeEnv: 'production', allowDestructiveSeed: undefined, existingUsers: 0 })).toMatch(/production/);
    expect(seedSkipReason({ nodeEnv: 'production', allowDestructiveSeed: 'false', existingUsers: 0 })).toMatch(/production/);
  });

  it('wipes and reseeds only with ALLOW_DESTRUCTIVE_SEED=true', () => {
    expect(seedSkipReason({ nodeEnv: 'production', allowDestructiveSeed: 'true', existingUsers: 5 })).toBeNull();
  });
});

describe('usesKnownSeedPasswords', () => {
  it('only allows the documented passwords on a developer machine', () => {
    expect(usesKnownSeedPasswords('development')).toBe(true);
    expect(usesKnownSeedPasswords(undefined)).toBe(true);
    expect(usesKnownSeedPasswords('test')).toBe(false);
    expect(usesKnownSeedPasswords('production')).toBe(false);
  });
});
