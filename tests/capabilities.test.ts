import { describe, expect, it } from 'vitest';
import { normalizeAvailability, probeChromeAICapabilities } from '../src/services/capabilities';

describe('capabilities probe', () => {
  it('normalizes legacy and standard availability strings', () => {
    expect(normalizeAvailability('readily')).toBe('available');
    expect(normalizeAvailability('available')).toBe('available');
    expect(normalizeAvailability('after-download')).toBe('downloadable');
    expect(normalizeAvailability('downloadable')).toBe('downloadable');
    expect(normalizeAvailability('downloading')).toBe('downloading');
    expect(normalizeAvailability('no')).toBe('unavailable');
    expect(normalizeAvailability(undefined)).toBe('unavailable');
  });

  it('probes standard global LanguageModel API when present', async () => {
    const caps = await probeChromeAICapabilities({
      LanguageModel: {
        availability: async () => 'available',
        params: async () => ({ defaultTopK: 3, maxTopK: 8, defaultTemperature: 1.0, maxTemperature: 2.0 }),
        create: async () => ({ prompt: async () => 'ok' }),
      },
      navigator: { onLine: true, gpu: {}, deviceMemory: 16 },
    });

    expect(caps.languageModelApi).toBe('standard-global');
    expect(caps.status).toBe('available');
    expect(caps.defaultTopK).toBe(3);
    expect(caps.hasWebGpu).toBe(true);
    expect(caps.deviceMemoryGb).toBe(16);
  });

  it('falls back to legacy window.ai.languageModel when global LanguageModel is absent', async () => {
    const caps = await probeChromeAICapabilities({
      ai: {
        languageModel: {
          capabilities: async () => ({ available: 'after-download', defaultTopK: 5 }),
          create: async () => ({ prompt: async () => 'ok' }),
        },
      },
      navigator: { onLine: false },
    });

    expect(caps.languageModelApi).toBe('legacy-window-ai');
    expect(caps.status).toBe('downloadable');
    expect(caps.defaultTopK).toBe(5);
    expect(caps.online).toBe(false);
  });

  it('reports none/unavailable cleanly when no Chrome Built-in AI API exists', async () => {
    const caps = await probeChromeAICapabilities({
      navigator: { onLine: true },
    });
    expect(caps.languageModelApi).toBe('none');
    expect(caps.status).toBe('unavailable');
  });
});
