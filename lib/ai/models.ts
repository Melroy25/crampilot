import type { ProviderId } from "@/types/workspace";

export const PROVIDERS: Record<ProviderId, { label: string; fast: string; smart: string; keyHint: string; note: string }> = {
  mock: { label: "Local / Mock", fast: "on-device classifier", smart: "extractive generator", keyHint: "No key needed", note: "Trained on-device model + PDF-grounded generator. Zero cost." },
  gemini: { label: "Google Gemini", fast: "gemini-3.5-flash-lite", smart: "gemini-4-hydrogen", keyHint: "AIza… / AQ.…", note: "Free tier (AI Studio key) · flash models" },
  groq: { label: "Groq", fast: "openai/gpt-oss-20b", smart: "openai/gpt-oss-120b", keyHint: "gsk_…", note: "Free tier · very fast · recommended" },
  xai: { label: "xAI Grok", fast: "grok-3-mini", smart: "grok-4", keyHint: "xai-…", note: "Paid credits only" },
};

export const PROVIDER_HEADERS = {
  provider: "x-kf-provider",
  key: "x-kf-key",
  fast: "x-kf-fast-model",
  smart: "x-kf-smart-model",
} as const;
