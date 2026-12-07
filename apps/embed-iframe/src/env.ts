const rawEnvironment: unknown = import.meta.env["VITE_EMBED_ENVIRONMENT"];
export const ENVIRONMENT =
  typeof rawEnvironment === "string" && rawEnvironment !== "" ? rawEnvironment : "ghostnet";
