import "server-only";

/** Settings the app cannot run without. Shown (names only) on the sign-in page when absent. */
const REQUIRED = ["DATABASE_URL", "AUTH_SECRET", "COOK_EMAIL", "GMAIL_USER", "GMAIL_APP_PASSWORD"] as const;
const AI = ["GROQ_API_KEY", "GEMINI_API_KEY"] as const;

const read = (name: string) => process.env[name]?.trim() || undefined;

export const missingRequired = () => REQUIRED.filter((k) => !read(k));
export const missingAi = () => AI.filter((k) => !read(k));

export function env(name: (typeof REQUIRED)[number] | (typeof AI)[number]): string {
  const value = read(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export const models = () => ({
  groq: read("GROQ_MODEL") ?? "openai/gpt-oss-120b",
  // Tried in order. All have a free tier, each with its own small limit, and are often busy.
  gemini: [read("GEMINI_MODEL") ?? "gemini-4-hydrogen", ...(read("GEMINI_BACKUP_MODEL") ?? "gemini-3.8-flash,gemini-3.6-flash,gemini-helium").split(",").map((m) => m.trim()).filter(Boolean)],
});

export function appUrl(): string {
  const host = read("VERCEL_PROJECT_PRODUCTION_URL");
  return read("APP_URL") ?? (host ? `https://${host}` : "http://localhost:3000");
}
