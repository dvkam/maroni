/* istanbul ignore file */
import { type PersistedState } from "redux-persist";

export type MigrationState = PersistedState | Record<string, unknown>;

export type MigrationManifest = {
  [key: string]: (state: MigrationState) => MigrationState | Promise<MigrationState>;
};
const isPersistedState = (value: unknown): value is NonNullable<PersistedState> =>
  typeof value === "object" &&
  value !== null &&
  "_persist" in value &&
  typeof value._persist === "object" &&
  value._persist !== null;

/**
 * Custom redux-persist createMigrate function that allows async migrations.
 */
export function createAsyncMigrate(
  migrations: MigrationManifest,
  config?: { debug: boolean }
): (state: PersistedState, currentVersion: number) => Promise<PersistedState> {
  const { debug } = config ?? {};

  return async (state: PersistedState, currentVersion: number): Promise<PersistedState> => {
    if (!state) {
      if (process.env["NODE_ENV"] !== "production" && debug) {
        console.log("redux-persist: no inbound state, skipping migration");
      }
      return undefined;
    }

    const inboundVersion: number = state._persist.version;
    if (inboundVersion === currentVersion) {
      if (process.env["NODE_ENV"] !== "production" && debug) {
        console.log("redux-persist: versions match, noop migration");
      }
      return state;
    }

    if (inboundVersion > currentVersion) {
      if (process.env["NODE_ENV"] !== "production") {
        console.error("redux-persist: downgrading version is not supported");
      }
      return state;
    }

    const migrationKeys = Object.keys(migrations)
      .map(ver => parseInt(ver))
      .filter(key => currentVersion >= key && key > inboundVersion);
    migrationKeys.sort((a, b) => a - b);

    if (process.env["NODE_ENV"] !== "production" && debug) {
      console.log("redux-persist: migrationKeys", migrationKeys);
    }

    let migratedState: MigrationState = state;
    for (const versionKey of migrationKeys) {
      if (process.env["NODE_ENV"] !== "production" && debug) {
        console.log("redux-persist: running migration for versionKey", versionKey);
      }
      const migration = migrations[versionKey];
      if (migration) {
        migratedState = await migration(migratedState);
      }
    }
    return isPersistedState(migratedState) ? migratedState : undefined;
  };
}
