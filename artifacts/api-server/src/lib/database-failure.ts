/** Public diagnostics only: never return database messages or connection strings. */
export function databaseFailure(error: unknown): { error: string } | null {
  const visited = new Set<unknown>();
  function classify(value: unknown): { error: string } | null {
    if (!value || typeof value !== "object" || visited.has(value)) return null;
    visited.add(value);
    const entry = value as { code?: unknown; cause?: unknown; errors?: unknown };
    const code = typeof entry.code === "string" ? entry.code : "";
    if (["42P01", "42703", "3F000"].includes(code)) {
      return { error: "DATABASE_SCHEMA_UNAVAILABLE" };
    }
    if (["28P01", "28000", "3D000", "42501"].includes(code)) {
      return { error: "DATABASE_CONFIGURATION_ERROR" };
    }
    if (/^08[A-Z0-9]{3}$/.test(code) || [
      "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN",
      "53300", "57P01", "57P02", "57P03",
    ].includes(code)) {
      return { error: "DATABASE_UNAVAILABLE" };
    }
    const cause = classify(entry.cause);
    if (cause) return cause;
    if (Array.isArray(entry.errors)) {
      for (const child of entry.errors) {
        const result = classify(child);
        if (result) return result;
      }
    }
    return null;
  }
  return classify(error);
}
