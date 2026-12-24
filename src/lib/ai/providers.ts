import "server-only";
import { GoogleGenAI } from "@google/genai";
import { db } from "../db";
import { missingAi, models } from "../env";

export type Schema = Record<string, unknown>;
export type Image = { mime: string; base64: string };
export type Check<T> = { value: T } | { problems: string[] };
type Job<T> = {
  task: string; system: string; prompt: string; schema: Schema; maxTokens: number;
  images?: Image[];
  /** Turns raw JSON into a trusted value, or explains what's wrong so the model can fix it. */
  check: (raw: unknown) => Check<T>;
};

/** An error whose message is safe and useful to show to the family. */
export class FriendlyError extends Error {}
class RateLimited extends Error { constructor(readonly retryAfter: number) { super(`rate limited, retry after ${retryAfter}s`); } }

async function groq(job: Job<unknown>, prompt: string, model: string): Promise<string> {
  // Groq's free tier allows 8K tokens a minute and counts the reserved answer, so stay inside it.
  const promptTokens = Math.ceil((job.system.length + prompt.length + JSON.stringify(job.schema).length) / 3.4);
  const res = await fetch(`${process.env.GROQ_BASE_URL ?? "https://api.groq.com/openai/v1"}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY!.trim()}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({
      model, temperature: 0.7, reasoning_effort: "low", include_reasoning: false,
      max_completion_tokens: Math.max(1500, Math.min(job.maxTokens, 7800 - promptTokens)),
      messages: [{ role: "system", content: job.system }, { role: "user", content: prompt }],
      response_format: { type: "json_schema", json_schema: { name: job.task, strict: true, schema: job.schema } },
    }),
  });
  if (res.status === 429) throw new RateLimited(Number(res.headers.get("retry-after")) || 60);
  if (!res.ok) throw new Error(`Groq ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = (await res.json()) as { choices?: { message?: { content?: string }; finish_reason?: string }[] };
  const choice = body.choices?.[0];
  if (choice?.finish_reason === "length") throw new Error("Groq answer was cut off");
  if (!choice?.message?.content) throw new Error("Groq returned an empty answer");
  return choice.message.content;
}

async function gemini(job: Job<unknown>, prompt: string, model: string): Promise<string> {
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY!.trim(),
    httpOptions: process.env.GEMINI_BASE_URL ? { baseUrl: process.env.GEMINI_BASE_URL } : undefined,
  });
  const result = await ai.interactions.create(
    {
      model,
      store: false, // don't keep the family's data on Google's side as a saved interaction
      system_instruction: job.system,
      input: [
        { type: "text", text: prompt },
        ...(job.images ?? []).map((i) => ({ type: "image" as const, data: i.base64, mime_type: i.mime as "image/jpeg" })),
      ],
      generation_config: { thinking_level: job.images ? "medium" : "low", max_output_tokens: 16_000 },
      response_format: { type: "text", mime_type: "application/json", schema: job.schema },
    },
    { timeout_ms: 60_000, retries: { strategy: "none" } },
  );
  if (!result.output_text) throw new Error(`Gemini returned an empty answer (${result.status ?? "no status"})`);
  return result.output_text;
}

async function log(task: string, model: string, ok: boolean, detail: string, started: number) {
  try {
    await db()`insert into ai_calls (task, model, ok, detail, ms) values (${task}, ${model}, ${ok}, ${detail.slice(0, 500)}, ${Date.now() - started})`;
  } catch (e) { console.error("Could not log AI call", e); }
}

function parse<T>(job: Job<T>, text: string): Check<T> {
  try { return job.check(JSON.parse(text)); } catch { return { problems: ["The answer was not valid JSON."] }; }
}

/**
 * Text jobs go to Groq first and fall back to Gemini when Groq is out of quota, down, or keeps
 * giving unusable answers. Anything with a photo only ever goes to Gemini.
 */
export async function runAi<T>(job: Job<T>): Promise<{ value: T; model: string }> {
  const missing = missingAi(), names = models();
  const hasGroq = !missing.includes("GROQ_API_KEY"), hasGemini = !missing.includes("GEMINI_API_KEY");
  if (job.images?.length && !hasGemini) throw new FriendlyError("Photo reading isn't set up yet: the Gemini key is missing. You can still type the list.");
  if (!hasGroq && !hasGemini) throw new FriendlyError("The planner isn't set up yet: no Groq or Gemini key has been added.");

  const route: { call: typeof groq; model: string }[] = [];
  if (hasGroq && !job.images?.length) route.push({ call: groq, model: names.groq });
  if (hasGemini) for (const model of new Set(names.gemini)) route.push({ call: gemini, model });

  // Two of these must fit inside one 300-second function, so stop starting new tries after a while.
  const stopAt = Date.now() + 80_000;
  for (const { call, model } of route) {
    let prompt = job.prompt, waited = false;
    for (let attempt = 0; attempt < 2 && Date.now() < stopAt; attempt++) {
      const started = Date.now();
      try {
        const result = parse(job, await call(job, prompt, model));
        if ("value" in result) {
          await log(job.task, model, true, "", started);
          return { value: result.value, model };
        }
        await log(job.task, model, false, result.problems.join(" "), started);
        prompt = `${job.prompt}\n\nYour previous answer broke these rules. Fix them all:\n- ${result.problems.slice(0, 12).join("\n- ")}`;
      } catch (e) {
        await log(job.task, model, false, e instanceof Error ? e.message : String(e), started);
        // With no Gemini to fall back on, a short wait for Groq's per-minute limit is worth it.
        if (e instanceof RateLimited && !hasGemini && !waited && e.retryAfter <= 60) {
          waited = true; attempt--;
          await new Promise((r) => setTimeout(r, e.retryAfter * 1000 + 500));
          continue;
        }
        break;
      }
    }
  }
  throw new FriendlyError(job.images?.length
    ? "The photo reader is busy or out of free uses right now. Try again in a minute, or type the list."
    : "The planner is busy or out of free uses right now. Nothing was changed. Try again in a minute.");
}
