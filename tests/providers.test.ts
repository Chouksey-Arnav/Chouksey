import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ db: () => async () => [] }));
import { runAi } from "@/lib/ai/providers";

const job = { task: "t", system: "s", prompt: "p", schema: {}, maxTokens: 100, check: (r: unknown) => ((r as { n?: number }).n === 1 ? { value: 1 } : { problems: ["n must be 1"] }) };
const json = (status: number, body: unknown, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const good = () => json(200, { choices: [{ message: { content: '{"n":1}' }, finish_reason: "stop" }] });
let replies: (() => Response)[] = [], bodies: string[] = [];
beforeEach(() => {
  vi.useFakeTimers(); vi.stubEnv("GROQ_API_KEY", "k"); vi.stubEnv("GEMINI_API_KEY", ""); bodies = [];
  vi.stubGlobal("fetch", async (_: string, init: { body: string }) => { bodies.push(init.body); return (replies.shift() ?? (() => json(500, {})))(); });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const run = async () => { const p = runAi(job).then((v) => v.value, (e: Error) => e.message); await vi.runAllTimersAsync(); return p; };

it("uses an answer Groq refused when our own checks accept it", async () => { replies = [() => json(400, { error: { failed_generation: '{"n":1}' } })]; expect(await run()).toBe(1); });
it("tells the model what was wrong with a refused answer", async () => { replies = [() => json(400, { error: { failed_generation: '{"n":2}' } }), good]; expect(await run()).toBe(1); expect(bodies[1]).toContain("n must be 1"); });
it("waits out an overload", async () => { replies = [() => json(503, {}), () => json(503, {}), good]; expect(await run()).toBe(1); });
it("waits for the per-minute limit, but not for a daily one", async () => {
  replies = [() => json(429, {}, { "retry-after": "20" }), good]; expect(await run()).toBe(1);
  replies = [() => json(429, {}, { "retry-after": "900" }), good]; expect(await run()).toMatch(/Nothing was changed/); expect(bodies).toHaveLength(3);
});
it("gives up politely when it never recovers, and does not retry a bad key", async () => {
  replies = []; expect(await run()).toMatch(/Nothing was changed/); expect(bodies.length).toBeLessThanOrEqual(5);
  bodies = []; replies = [() => json(401, {})]; await run(); expect(bodies).toHaveLength(1);
});
