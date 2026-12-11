/** A stored record with the version marker that is written next to its fields. */
export type PersistedRecord = { _persist: { version: number; rehydrated: boolean } };

export type MigrationState = PersistedRecord | Record<string, unknown> | undefined;

/** Migrations by the version they bring a record to. */
export type MigrationManifest = {
  [version: string]: (state: MigrationState) => MigrationState | Promise<MigrationState>;
};

const NO_VERSION = -1;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const storedVersion = (state: Record<string, unknown>): number => {
  const metadata = state["_persist"];
  const version = isRecord(metadata) ? metadata["version"] : undefined;
  return typeof version === "number" ? version : NO_VERSION;
};

/**
 * Runs every migration between the version a stored record was written with and
 * `targetVersion`, in order. A record without a version is treated as older than all of them.
 * A record from a newer version is returned unchanged.
 */
export const migrateState = async (
  state: Record<string, unknown>,
  migrations: MigrationManifest,
  targetVersion: number
): Promise<Record<string, unknown>> => {
  const inboundVersion = storedVersion(state);
  if (inboundVersion >= targetVersion) {
    return state;
  }

  const versions = Object.keys(migrations)
    .map(key => Number.parseInt(key, 10))
    .filter(version => version > inboundVersion && version <= targetVersion);
  // Not toSorted: this also runs on the mobile JavaScript engine, which may lack it.
  versions.sort((a, b) => a - b);

  let migrated: MigrationState = state;
  for (const version of versions) {
    const migration = migrations[version];
    if (migration) {
      migrated = await migration(migrated);
    }
  }
  if (!isRecord(migrated)) {
    throw new Error("A state migration returned no state.");
  }
  return migrated;
};
