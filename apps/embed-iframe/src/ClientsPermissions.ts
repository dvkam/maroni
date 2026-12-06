import mainnetClientPermissions from "./mainnet-client-permissions.json";

interface Permissions {
  origins: string[];
  login: boolean;
  operations: boolean;
  signPayload: boolean;
}

const clientPermissions: Record<string, Permissions> = mainnetClientPermissions;

export const getPermissionsForOrigin = (origin: string): Permissions | null => {
  for (const key in clientPermissions) {
    const permissions = clientPermissions[key];
    if (permissions.origins.includes(origin)) {
      return permissions;
    }
  }
  return null;
};

export const getDAppByOrigin = (origin: string): string | null => {
  for (const key in clientPermissions) {
    const permissions = clientPermissions[key];
    if (permissions.origins.includes(origin)) {
      return key;
    }
  }
  return null;
};
