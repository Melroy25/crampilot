// Unified two-tier AI provider (server-only). Fast tier → PS 6 ambiguity checks; Smart tier → PS 1/PS 3 generation.
// Free-tier friendly: server default runs a fallback chain of FREE providers (Groq → Gemini free),
// retries once on rate limits, and temporarily skips a provider that rejects the key/billing.
// Every caller must handle `null` → deterministic local mode.
import "server-only";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import type { ProviderId } from "@/types/workspace";
import { PROVIDERS, PROVIDER_HEADERS } from "./models";

export type Tier = "fast" | "smart";
type LiveId = Exclude<ProviderId, "mock">;

export interface ResolvedProvider {
  provider: ProviderId;
  apiKey: string;
  fastModel: string;
  smartModel: string;
  fallbacks?: ResolvedProvider[];
}

const ENV_KEYS: Record<LiveId, string | undefined> = {
  gemini: process.env.GEMINI_API_KEY,
  groq: process.env.GROQ_API_KEY,
  xai: process.env.XAI_API_KEY,
};

/** Providers with a free tier. xAI is paid-only, so it is never used automatically. */
const FREE: LiveId[] = ["groq", "gemini"];

const BASE_URL: Record<"groq" | "xai", string> = {
  groq: "https://api.groq.com/openai/v1",
  xai: "https://api.x.ai/v1",
};

const MOCK: ResolvedProvider = { provider: "mock", apiKey: "", fastModel: PROVIDERS.mock.fast, smartModel: PROVIDERS.mock.smart };

function serverConfig(id: LiveId): ResolvedProvider | null {
  const apiKey = ENV_KEYS[id];
  if (!apiKey) return null;
  return {
    provider: id,
    apiKey,
    fastModel: (id === "gemini" ? process.env.GEMINI_FAST_MODEL : id === "groq" ? process.env.GROQ_FAST_MODEL : undefined) || PROVIDERS[id].fast,
    smartModel: (id === "gemini" ? process.env.GEMINI_SMART_MODEL : id === "groq" ? process.env.GROQ_SMART_MODEL : undefined) || PROVIDERS[id].smart,
  };
}

/** Resolve provider from per-session headers (Settings modal) or the server's free fallback chain. */
export function resolveProvider(headers: Headers): ResolvedProvider {
  const requested = (headers.get(PROVIDER_HEADERS.provider) ?? "") as ProviderId;
  const headerKey = headers.get(PROVIDER_HEADERS.key) ?? "";

  if (requested === "mock") return MOCK;

  if (requested && requested in PROVIDERS) {
    // Explicit choice in Settings: that provider only (user key, else server key).
    const id = requested as LiveId;
    const apiKey = headerKey || ENV_KEYS[id] || "";
    if (!apiKey) return MOCK;
    const base = serverConfig(id);
    return {
      provider: id,
      apiKey,
      fastModel: headers.get(PROVIDER_HEADERS.fast) || base?.fastModel || PROVIDERS[id].fast,
      smartModel: headers.get(PROVIDER_HEADERS.smart) || base?.smartModel || PROVIDERS[id].smart,
    };
  }

  // Server default: AI_PROVIDER first, then the other free providers that have keys.
  const preferred = process.env.AI_PROVIDER as ProviderId | undefined;
  if (preferred === "mock") return MOCK;
  const order = [...new Set<LiveId>([...(preferred && preferred in ENV_KEYS ? [preferred as LiveId] : []), ...FREE])];
  const chain = order.map(serverConfig).filter((x): x is ResolvedProvider => Boolean(x));
  if (!chain.length) return MOCK;
  return { ...chain[0], fallbacks: chain.slice(1) };
}

export const isLive = (p: ResolvedProvider) => p.provider !== "mock" && !!p.apiKey;

/* ------------------------------ circuit breaker ------------------------------ */
// A provider that rejects the key or needs billing (401/403) is skipped for 10 minutes.
const blockedUntil = new Map<string, number>();
const BLOCK_MS = 10 * 60_000;
const keyOf = (p: ResolvedProvider) => `${p.provider}:${p.apiKey.slice(-6)}`;

function statusOf(err: unknown): number | undefined {
  const e = err as { status?: number; code?: number; message?: string };
  if (typeof e?.status === "number") return e.status;
  const m = e?.message?.match(/"code"\s*:\s*(\d{3})/) ?? e?.message?.match(/\b(4\d\d|5\d\d)\b/);
  return m ? Number(m[1]) : undefined;
}

async function callOnce(p: ResolvedProvider, tier: Tier, system: string, prompt: string, signal: AbortSignal): Promise<string> {
  const model = tier === "fast" ? p.fastModel : p.smartModel;
  if (p.provider === "gemini") {
    const ai = new GoogleGenAI({ apiKey: p.apiKey });
    const res = await ai.models.generateContent({
      model,
      contents: prompt,
      config: { systemInstruction: system, responseMimeType: "application/json", temperature: tier === "fast" ? 0 : 0.3, abortSignal: signal },
    });
    return res.text ?? "";
  }
  const client = new OpenAI({ apiKey: p.apiKey, baseURL: BASE_URL[p.provider as "groq" | "xai"], maxRetries: 0 });
  const res = await client.chat.completions.create(
    {
      model,
      temperature: tier === "fast" ? 0 : 0.3,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt },
      ],
    },
    { signal },
  );
  return res.choices[0]?.message?.content ?? "";
}

export interface GenMeta {
  servedBy?: string; // "groq:openai/gpt-oss-20b"
}

/** Ask for a JSON object, walking the free fallback chain. Returns null when every provider fails. */
export async function generateJSON<T>(
  p: ResolvedProvider,
  tier: Tier,
  system: string,
  prompt: string,
  opts: { timeoutMs?: number; signal?: AbortSignal; meta?: GenMeta } = {},
): Promise<T | null> {
  if (!isLive(p)) return null;
  const chain = [p, ...(p.fallbacks ?? [])];
  for (const cand of chain) {
    if ((blockedUntil.get(keyOf(cand)) ?? 0) > Date.now()) continue;
    for (let attempt = 0; attempt < 2; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? (tier === "fast" ? 8000 : 25000));
      const onAbort = () => ctrl.abort();
      opts.signal?.addEventListener("abort", onAbort);
      try {
        const text = await callOnce(cand, tier, system, prompt, ctrl.signal);
        const json = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "");
        const out = JSON.parse(json) as T;
        if (opts.meta) opts.meta.servedBy = `${cand.provider}:${tier === "fast" ? cand.fastModel : cand.smartModel}`;
        return out;
      } catch (err) {
        if (opts.signal?.aborted) return null;
        const status = statusOf(err);
        console.warn(`[ai:${cand.provider}] ${status ?? ""} ${(err as Error).message?.slice(0, 160)}`);
        if (status === 401 || status === 403) {
          blockedUntil.set(keyOf(cand), Date.now() + BLOCK_MS);
          break; // next provider
        }
        if (status === 429 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 1500)); // free-tier rate limit: brief backoff, retry once
          continue;
        }
        break; // timeouts / bad JSON / other errors → next provider
      } finally {
        clearTimeout(timer);
        opts.signal?.removeEventListener("abort", onAbort);
      }
    }
  }
  return null;
}

/** Live connection test used by the Settings modal. Reports which provider in the chain answered. */
export async function testConnection(p: ResolvedProvider) {
  if (!isLive(p)) return { ok: true, provider: "mock", latencyMs: 0, message: "Local mode — no key required." };
  const t0 = Date.now();
  const meta: GenMeta = {};
  const r = await generateJSON<{ ok: boolean }>(p, "fast", "Reply with JSON only.", 'Return exactly {"ok": true}', { timeoutMs: 12000, meta });
  const chain = [p, ...(p.fallbacks ?? [])].map((c) => c.provider).join(" → ");
  return r?.ok
    ? { ok: true, provider: p.provider, latencyMs: Date.now() - t0, message: `Connected · ${meta.servedBy}${p.fallbacks?.length ? ` (chain: ${chain})` : ""}` }
    : { ok: false, provider: p.provider, latencyMs: Date.now() - t0, message: `No provider answered (${chain}). Check keys or model names.` };
}

/* ------------------------------ Vision (OCR) ------------------------------ */

/** Free vision models: Qwen 3.8 on Groq (default) and Gemini flash (free tier). Overridable via env. */
const visionModel = (p: ResolvedProvider) =>
  p.provider === "groq" ? process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b" : p.provider === "gemini" ? process.env.GEMINI_VISION_MODEL || p.fastModel : null;

async function visionOnce(p: ResolvedProvider, system: string, prompt: string, b64: string, mime: string, signal: AbortSignal) {
  const model = visionModel(p);
  if (!model) throw Object.assign(new Error("no vision model"), { status: 400 });
  if (p.provider === "gemini") {
    const ai = new GoogleGenAI({ apiKey: p.apiKey });
    const res = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType: mime, data: b64 } }] }],
      config: { systemInstruction: system, responseMimeType: "application/json", temperature: 0, maxOutputTokens: 8192, abortSignal: signal },
    });
    const reason = res.candidates?.[0]?.finishReason;
    return { text: res.text ?? "", model, truncated: reason === "MAX_TOKENS" };
  }
  const client = new OpenAI({ apiKey: p.apiKey, baseURL: BASE_URL[p.provider as "groq" | "xai"], maxRetries: 0 });
  const res = await client.chat.completions.create(
    {
      model,
      temperature: 0,
      max_tokens: 8192,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: `data:${mime};base64,${b64}` } }] },
      ],
    },
    { signal },
  );
  return { text: res.choices[0]?.message?.content ?? "", model, truncated: res.choices[0]?.finish_reason === "length" };
}

/** Vision → JSON across the free chain. `rateLimited` tells the client to back off and retry later. */
export async function visionJSON<T>(
  p: ResolvedProvider,
  system: string,
  prompt: string,
  b64: string,
  mime: string,
): Promise<{ data: T | null; servedBy?: string; rateLimited: boolean; truncated?: boolean }> {
  if (!isLive(p)) return { data: null, rateLimited: false };
  let rateLimited = false;
  for (const cand of [p, ...(p.fallbacks ?? [])]) {
    if (!visionModel(cand) || (blockedUntil.get(keyOf(cand)) ?? 0) > Date.now()) continue;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    try {
      const { text, model, truncated } = await visionOnce(cand, system, prompt, b64, mime, ctrl.signal);
      const json = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "");
      let data: T | null = null;
      try {
        data = JSON.parse(json) as T;
      } catch {
        // Truncated JSON: salvage the "text" field so the client can still compare/verify it.
        const m = json.match(/"text"\s*:\s*"((?:[^"\\]|\\.)*)/);
        if (!m) throw new Error("unparseable vision JSON");
        data = { text: JSON.parse(`"${m[1].replace(/\\$/, "")}"`) } as T;
      }
      return { data, servedBy: `${cand.provider}:${model}`, rateLimited: false, truncated: truncated || !json.trim().endsWith("}") };
    } catch (err) {
      const status = statusOf(err);
      console.warn(`[vision:${cand.provider}] ${status ?? ""} ${(err as Error).message?.slice(0, 160)}`);
      if (status === 401 || status === 403) blockedUntil.set(keyOf(cand), Date.now() + BLOCK_MS);
      if (status === 429) rateLimited = true;
    } finally {
      clearTimeout(timer);
    }
  }
  return { data: null, rateLimited };
}
