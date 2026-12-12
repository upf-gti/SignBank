export interface SeedGuardInput {
  nodeEnv: string | undefined;
  allowDestructiveSeed: string | undefined;
  existingUsers: number;
}

// The seed wipes every table, so it only runs on an empty database unless
// someone explicitly opts in, and never in production without that opt-in.
/** Returns why the seed must not run, or null when it may run. */
export function seedSkipReason({ nodeEnv, allowDestructiveSeed, existingUsers }: SeedGuardInput): string | null {
  if (allowDestructiveSeed === 'true') return null;
  if (nodeEnv === 'production') {
    return 'NODE_ENV is production; set ALLOW_DESTRUCTIVE_SEED=true to seed anyway';
  }
  if (existingUsers > 0) {
    return 'database already has data; set ALLOW_DESTRUCTIVE_SEED=true to wipe and reseed';
  }
  return null;
}

// Fixed, documented passwords are only acceptable on a developer machine.
export function usesKnownSeedPasswords(nodeEnv: string | undefined): boolean {
  return nodeEnv === undefined || nodeEnv === '' || nodeEnv === 'development';
}
