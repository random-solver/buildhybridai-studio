import { describe, expect, it } from 'vitest';
import { resolveHybridRoute } from '../src/services/hybridRouter';
import { classifyPromptSensitivity } from '../src/services/privacyClassifier';
import type { ChromeAICapabilities, RoutingPolicyConfig } from '../src/types';

function makeCaps(overrides: Partial<ChromeAICapabilities> = {}): ChromeAICapabilities {
  return {
    languageModelApi: 'standard-global',
    status: 'available',
    summarizerAvailable: false,
    translatorAvailable: false,
    languageDetectorAvailable: false,
    online: true,
    hasWebGpu: true,
    probedAt: '2026-11-26T14:00:00Z',
    ...overrides,
  };
}

function makePolicy(overrides: Partial<RoutingPolicyConfig> = {}): RoutingPolicyConfig {
  return {
    mode: 'privacy_guarded_hybrid',
    privacyGuardEnabled: true,
    allowCloudFallbackOnOfflineError: true,
    maxLocalTokens: 4096,
    latencyBudgetMs: 1200,
    cloudModel: 'gemini-2.5-flash',
    ...overrides,
  };
}

describe('hybridRouter', () => {
  it('blocks cloud upload and pins to on-device Nano when PII is detected with Privacy Guard ON', () => {
    const sensitivity = classifyPromptSensitivity({
      prompt: 'Contact jane@example.com regarding SSN 123-45-6789.',
    });
    const decision = resolveHybridRoute({
      capabilities: makeCaps({ status: 'available' }),
      sensitivity,
      policy: makePolicy({ mode: 'prefer_in_cloud', privacyGuardEnabled: true }),
      firebaseConfigured: true,
    });

    expect(decision.targetBackend).toBe('on-device-nano');
    expect(decision.firebaseSdkMode).toBe('only_on_device');
    expect(decision.fallbackPermitted).toBe(false);
  });

  it('blocks execution with policy error if user forces ONLY_IN_CLOUD on unredacted PII', () => {
    const sensitivity = classifyPromptSensitivity({
      prompt: 'Token ghp_1234567890abcdefghijklmnop leaked.',
    });
    const decision = resolveHybridRoute({
      capabilities: makeCaps({ status: 'available' }),
      sensitivity,
      policy: makePolicy({ mode: 'only_in_cloud', privacyGuardEnabled: true }),
      firebaseConfigured: true,
    });

    expect(decision.targetBackend).toBe('blocked-by-policy');
    expect(decision.blockedReason).toContain('Privacy Guard');
  });

  it('falls back to Firebase AI Cloud in prefer_on_device when Nano is unavailable and Firebase is configured', () => {
    const sensitivity = classifyPromptSensitivity({
      prompt: 'Summarize public open-source release notes for Vite 7.',
    });
    const decision = resolveHybridRoute({
      capabilities: makeCaps({ status: 'unavailable', languageModelApi: 'none' }),
      sensitivity,
      policy: makePolicy({ mode: 'prefer_on_device' }),
      firebaseConfigured: true,
    });

    expect(decision.targetBackend).toBe('firebase-ai-cloud');
    expect(decision.firebaseSdkMode).toBe('prefer_on_device');
  });

  it('escalates multimodal non-sensitive workloads to Firebase AI Cloud in privacy_guarded_hybrid', () => {
    const sensitivity = classifyPromptSensitivity({
      prompt: 'Analyze attached architecture diagram.',
      hasMultimodalInput: true,
    });
    const decision = resolveHybridRoute({
      capabilities: makeCaps({ status: 'available' }),
      sensitivity,
      policy: makePolicy({ mode: 'privacy_guarded_hybrid' }),
      firebaseConfigured: true,
    });

    expect(decision.targetBackend).toBe('firebase-ai-cloud');
    expect(decision.firebaseSdkMode).toBe('prefer_in_cloud');
  });

  it('routes to local-evaluator when offline and Nano is unavailable', () => {
    const sensitivity = classifyPromptSensitivity({
      prompt: 'Draft release checklist.',
    });
    const decision = resolveHybridRoute({
      capabilities: makeCaps({ status: 'unavailable', online: false }),
      sensitivity,
      policy: makePolicy({ mode: 'prefer_on_device' }),
      firebaseConfigured: true,
    });

    expect(decision.targetBackend).toBe('local-evaluator');
  });
});
