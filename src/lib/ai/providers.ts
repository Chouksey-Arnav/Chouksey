import "server-only";
import { GoogleGenAI } from "@google/genai";
import { db } from "../db";
import { missingAi, models } from "../env";

export type Schema = Record<string, unknown>;
export type Image = { mime: string; base64: string };
export type Check<T> = { value: T } | { problems: string[] };
type Job<T> = {
  task: string; system: string; schema: Schema; maxTokens: number;
  /** A function is asked again for every try, so a job can shrink to what is still missing. */
  prompt: string | (() => string);
  images?: Image[];
  /** Turns raw JSON into a trusted value, or explains what's wrong so the model can fix it. */
  check: (raw: unknown) => Check<T>;
};

/** An error whose message is safe and useful to show to the family. */
export class FriendlyError extends Error {}
/** The provider is fine but can't answer right now. `wait` is seconds, when it told us. */
class Busy extends Error { constructor(message: string, readonly wait?: number) { super(message); } }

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
  if (res.status === 429) { const wait = Number(res.headers.get("retry-after")) || 60; throw new Busy(`Groq 429, retry after ${wait}s`, wait); }
  if (!res.ok) {
    const text = await res.text();
    if (res.status >= 500) throw new Busy(`Groq ${res.status}: ${text.slice(0, 300)}`);
    // Even in strict mode Groq sometimes refuses its own answer over one wrong word. It sends the
    // answer along, so let our own checks judge it: they repair what's safe and explain the rest.
    const rejected = failedAnswer(text);
    if (rejected) return rejected;
    throw new Error(`Groq ${res.status}: ${text.slice(0, 450)}`);
  }
  const body = (await res.json()) as { choices?: { message?: { content?: string }; finish_reason?: string }[] };
  const choice = body.choices?.[0];
  if (choice?.finish_reason === "length") throw new Error("Groq answer was cut off");
  if (!choice?.message?.content) throw new Error("Groq returned an empty answer");
  return choice.message.content;
}

function failedAnswer(text: string): string | undefined {
  try {
    const answer = (JSON.parse(text) as { error?: { failed_generation?: unknown } }).error?.failed_generation;
    return typeof answer === "string" && answer.trim() ? answer : answer && typeof answer === "object" ? JSON.stringify(answer) : undefined;
  } catch { return undefined; }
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
    // A slow text answer isn't worth waiting for: Groq is usually ready again by then.
    { timeout_ms: job.images ? 60_000 : 30_000, retries: { strategy: "none" } },
  ).catch((e: unknown) => {
    const status = (e as { status?: unknown } | null)?.status;
    const wait = status === 429 && /retry in (\d+)/i.exec(String((e as Error).message))?.[1];
    if (wait) throw new Busy((e as Error).message, Number(wait)); // the per-minute limit
    if (typeof status === "number" && status >= 500) throw new Busy(e instanceof Error ? e.message : `Gemini ${status}`);
    throw e; // any other 429 means the free quota is used up, so waiting won't help
  });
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

  const route: { call: typeof groq; model: string; problems: string[]; readyAt: number; wrong: number; busy: number; done: boolean }[] = [];
  const add = (call: typeof groq, model: string) => route.push({ call, model, problems: [], readyAt: 0, wrong: 0, busy: 0, done: false });
  if (hasGroq && !job.images?.length) add(groq, names.groq);
  if (hasGemini) for (const model of new Set(names.gemini)) add(gemini, model);

  // Always use the first provider that is ready. One that is busy gets another turn after a pause.
  // Two of these must fit inside one 300-second function, so stop starting new tries after a while.
  const stopAt = Date.now() + 85_000;
  while (Date.now() < stopAt) {
    const left = route.filter((r) => !r.done);
    if (!left.length) break;
    const next = left.find((r) => r.readyAt <= Date.now());
    if (!next) {
      const at = Math.min(...left.map((r) => r.readyAt));
      if (at >= stopAt) break;
      await new Promise((r) => setTimeout(r, at - Date.now()));
      continue;
    }
    const started = Date.now(), base = typeof job.prompt === "function" ? job.prompt() : job.prompt;
    const prompt = next.problems.length ? `${base}\n\nYour previous answer broke these rules. Don't do it again:\n- ${next.problems.slice(0, 12).join("\n- ")}` : base;
    try {
      const result = parse(job, await next.call(job, prompt, next.model));
      if ("value" in result) {
        await log(job.task, next.model, true, "", started);
        return { value: result.value, model: next.model };
      }
      await log(job.task, next.model, false, result.problems.join(" "), started);
      if (++next.wrong >= 4) next.done = true;
      next.problems = result.problems;
    } catch (e) {
      await log(job.task, next.model, false, e instanceof Error ? e.message : String(e), started);
      const wait = e instanceof Busy ? e.wait ?? 6 * 2 ** next.busy : Infinity;
      if (wait > 60 || ++next.busy > 4) next.done = true;
      else next.readyAt = Date.now() + wait * 1000 + 300;
    }
  }
  throw new FriendlyError(job.images?.length
    ? "The photo reader is busy or out of free uses right now. Try again in a minute, or type the list."
    : "The planner is busy or out of free uses right now. Nothing was changed. Try again in a minute.");
}
