import type { UsageMeter } from "@/lib/types";

export type LlmProvider = "anthropic" | "openai" | "gemini";
export type LlmRole = "chef" | "critic";

export type JsonRequest = {
  system: string;
  prompt: string;
  role: LlmRole;
  temperature?: number;
  maxTokens?: number;
};

export type JsonResponse = {
  text: string;
  provider: LlmProvider;
  model: string;
  usage: UsageMeter;
};

const DEFAULT_MODELS: Record<LlmProvider, Record<LlmRole, string>> = {
  anthropic: { chef: "claude-sonnet-4-5", critic: "claude-haiku-4-5" },
  openai: { chef: "gpt-5.1", critic: "gpt-5-mini" },
  gemini: { chef: "gemini-2.5-pro", critic: "gemini-2.5-flash" },
};

const PRICE_PER_MTOK: Record<LlmProvider, { input: number; output: number }> = {
  anthropic: { input: 3, output: 15 },
  openai: { input: 1.25, output: 10 },
  gemini: { input: 1.25, output: 10 },
};

const KEY_ENV: Record<LlmProvider, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  gemini: "GEMINI_API_KEY",
};

export function availableProviders(): LlmProvider[] {
  const configured = (process.env.LLM_PROVIDER_ORDER ?? "anthropic,openai,gemini")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter((value): value is LlmProvider => value === "anthropic" || value === "openai" || value === "gemini");
  return configured.filter((provider) => Boolean(process.env[KEY_ENV[provider]]));
}

export function isLiveAvailable(): boolean {
  return availableProviders().length > 0;
}

export function modelFor(provider: LlmProvider, role: LlmRole): string {
  const key = `${provider.toUpperCase()}_${role.toUpperCase()}_MODEL`;
  return process.env[key] ?? DEFAULT_MODELS[provider][role];
}

export function llmStatus(): { live: boolean; providers: LlmProvider[]; offlineReason: string | null } {
  const providers = availableProviders();
  return {
    live: providers.length > 0,
    providers,
    offlineReason: providers.length ? null : "No LLM API key is configured; the deterministic offline crew is running.",
  };
}

function costFor(provider: LlmProvider, inputTokens: number, outputTokens: number): number {
  const prices = PRICE_PER_MTOK[provider];
  return (inputTokens / 1_000_000) * prices.input + (outputTokens / 1_000_000) * prices.output;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, onTimeout: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(new Error(`LLM request exceeded ${Math.round(ms / 1000)}s`));
    }, ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callAnthropic(request: JsonRequest, signal: AbortSignal): Promise<JsonResponse> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const model = modelFor("anthropic", request.role);
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const message = (await client.messages.create(
    {
      model,
      max_tokens: request.maxTokens ?? 4096,
      system: request.system,
      messages: [{ role: "user", content: request.prompt }],
    },
    { signal },
  )) as {
    content: { type: string; text?: string }[];
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  const text = message.content
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("\n");
  const tokensIn = message.usage?.input_tokens ?? 0;
  const tokensOut = message.usage?.output_tokens ?? 0;
  return {
    text,
    provider: "anthropic",
    model,
    usage: { tokensIn, tokensOut, costUsd: costFor("anthropic", tokensIn, tokensOut) },
  };
}

async function callOpenAI(request: JsonRequest, signal: AbortSignal): Promise<JsonResponse> {
  const { default: OpenAI } = await import("openai");
  const model = modelFor("openai", request.role);
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const response = (await client.chat.completions.create(
    {
      model,
      temperature: request.temperature ?? 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: request.prompt },
      ],
    },
    { signal },
  )) as {
    choices?: { message?: { content?: string | null } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = response.choices?.[0]?.message?.content ?? "";
  const tokensIn = response.usage?.prompt_tokens ?? 0;
  const tokensOut = response.usage?.completion_tokens ?? 0;
  return {
    text,
    provider: "openai",
    model,
    usage: { tokensIn, tokensOut, costUsd: costFor("openai", tokensIn, tokensOut) },
  };
}

async function callGemini(request: JsonRequest, signal: AbortSignal): Promise<JsonResponse> {
  const { GoogleGenAI } = await import("@google/genai");
  const model = modelFor("gemini", request.role);
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const response = (await ai.models.generateContent({
    model,
    contents: request.prompt,
    config: {
      systemInstruction: request.system,
      responseMimeType: "application/json",
      temperature: request.temperature ?? 0.2,
      maxOutputTokens: request.maxTokens ?? 4096,
      abortSignal: signal,
    },
  })) as {
    text?: string;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  const text = response.text ?? "";
  const tokensIn = response.usageMetadata?.promptTokenCount ?? 0;
  const tokensOut = response.usageMetadata?.candidatesTokenCount ?? 0;
  return {
    text,
    provider: "gemini",
    model,
    usage: { tokensIn, tokensOut, costUsd: costFor("gemini", tokensIn, tokensOut) },
  };
}

export async function generateJson(request: JsonRequest): Promise<JsonResponse> {
  const providers = availableProviders();
  if (!providers.length) {
    throw new Error("No LLM provider is configured");
  }
  const errors: string[] = [];
  for (const provider of providers) {
    const controller = new AbortController();
    try {
      const call =
        provider === "anthropic"
          ? callAnthropic(request, controller.signal)
          : provider === "openai"
            ? callOpenAI(request, controller.signal)
            : callGemini(request, controller.signal);
      return await withTimeout(call, 20_000, () => controller.abort());
    } catch (error) {
      errors.push(`${provider}: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }
  throw new Error(`All LLM providers failed. ${errors.join(" | ")}`);
}
