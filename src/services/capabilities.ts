import type { ChromeAICapabilities, NanoAvailabilityStatus } from '../types';

export interface LanguageModelSessionLike {
  prompt(input: string, options?: { signal?: AbortSignal }): Promise<string>;
  promptStreaming?(input: string, options?: { signal?: AbortSignal }): AsyncIterable<string>;
  destroy?(): void;
  inputUsage?: number;
  inputQuota?: number;
}

export interface GlobalLanguageModelLike {
  availability?(options?: Record<string, unknown>): Promise<string>;
  params?(): Promise<{
    defaultTopK?: number;
    maxTopK?: number;
    defaultTemperature?: number;
    maxTemperature?: number;
  }>;
  create(options?: {
    systemPrompt?: string;
    initialPrompts?: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    temperature?: number;
    topK?: number;
    signal?: AbortSignal;
  }): Promise<LanguageModelSessionLike>;
}

export interface LegacyWindowAILike {
  languageModel?: {
    capabilities?(): Promise<{
      available?: string;
      defaultTopK?: number;
      maxTopK?: number;
      defaultTemperature?: number;
      maxTemperature?: number;
    }>;
    create(options?: {
      systemPrompt?: string;
      temperature?: number;
      topK?: number;
      signal?: AbortSignal;
    }): Promise<LanguageModelSessionLike>;
  };
}

export interface CapabilityEnvironment {
  LanguageModel?: GlobalLanguageModelLike;
  ai?: LegacyWindowAILike;
  Summarizer?: unknown;
  Translator?: unknown;
  LanguageDetector?: unknown;
  navigator?: {
    onLine?: boolean;
    gpu?: unknown;
    deviceMemory?: number;
  };
}

export function normalizeAvailability(raw?: string): NanoAvailabilityStatus {
  switch ((raw ?? '').toLowerCase()) {
    case 'available':
    case 'readily':
      return 'available';
    case 'downloadable':
    case 'after-download':
      return 'downloadable';
    case 'downloading':
      return 'downloading';
    default:
      return 'unavailable';
  }
}

export function getBrowserEnvironment(): CapabilityEnvironment {
  const g = globalThis as unknown as CapabilityEnvironment & {
    window?: CapabilityEnvironment;
  };
  return {
    LanguageModel: g.LanguageModel,
    ai: g.ai ?? g.window?.ai,
    Summarizer: g.Summarizer,
    Translator: g.Translator,
    LanguageDetector: g.LanguageDetector,
    navigator: typeof navigator !== 'undefined' ? (navigator as CapabilityEnvironment['navigator']) : undefined,
  };
}

export async function probeChromeAICapabilities(
  env: CapabilityEnvironment = getBrowserEnvironment()
): Promise<ChromeAICapabilities> {
  const online = env.navigator?.onLine ?? true;
  const hasWebGpu = Boolean(env.navigator?.gpu);
  const deviceMemoryGb = env.navigator?.deviceMemory;
  const summarizerAvailable = Boolean(env.Summarizer);
  const translatorAvailable = Boolean(env.Translator);
  const languageDetectorAvailable = Boolean(env.LanguageDetector);
  const probedAt = new Date().toISOString();

  if (env.LanguageModel && typeof env.LanguageModel.create === 'function') {
    let status: NanoAvailabilityStatus = 'unavailable';
    let defaultTopK: number | undefined;
    let maxTopK: number | undefined;
    let defaultTemperature: number | undefined;
    let maxTemperature: number | undefined;

    try {
      if (typeof env.LanguageModel.availability === 'function') {
        const rawStatus = await env.LanguageModel.availability({
          expectedOutputs: [{ type: 'text', languages: ['en'] }],
        });
        status = normalizeAvailability(rawStatus);
      } else {
        status = 'available';
      }
      if (typeof env.LanguageModel.params === 'function') {
        const params = await env.LanguageModel.params();
        defaultTopK = params?.defaultTopK;
        maxTopK = params?.maxTopK;
        defaultTemperature = params?.defaultTemperature;
        maxTemperature = params?.maxTemperature;
      }
    } catch {
      status = 'unavailable';
    }

    return {
      languageModelApi: 'standard-global',
      status,
      summarizerAvailable,
      translatorAvailable,
      languageDetectorAvailable,
      defaultTopK,
      maxTopK,
      defaultTemperature,
      maxTemperature,
      online,
      hasWebGpu,
      deviceMemoryGb,
      probedAt,
    };
  }

  if (env.ai?.languageModel && typeof env.ai.languageModel.create === 'function') {
    let status: NanoAvailabilityStatus = 'unavailable';
    let defaultTopK: number | undefined;
    let maxTopK: number | undefined;
    let defaultTemperature: number | undefined;
    let maxTemperature: number | undefined;

    try {
      if (typeof env.ai.languageModel.capabilities === 'function') {
        const caps = await env.ai.languageModel.capabilities();
        status = normalizeAvailability(caps?.available);
        defaultTopK = caps?.defaultTopK;
        maxTopK = caps?.maxTopK;
        defaultTemperature = caps?.defaultTemperature;
        maxTemperature = caps?.maxTemperature;
      } else {
        status = 'available';
      }
    } catch {
      status = 'unavailable';
    }

    return {
      languageModelApi: 'legacy-window-ai',
      status,
      summarizerAvailable,
      translatorAvailable,
      languageDetectorAvailable,
      defaultTopK,
      maxTopK,
      defaultTemperature,
      maxTemperature,
      online,
      hasWebGpu,
      deviceMemoryGb,
      probedAt,
    };
  }

  return {
    languageModelApi: 'none',
    status: 'unavailable',
    summarizerAvailable,
    translatorAvailable,
    languageDetectorAvailable,
    online,
    hasWebGpu,
    deviceMemoryGb,
    probedAt,
  };
}
