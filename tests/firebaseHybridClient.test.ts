import { InferenceMode } from 'firebase/ai';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildHybridParams,
  executeHybridPrompt,
  isFirebaseConfigValid,
  mapSdkInferenceMode,
  resetFirebaseBundleCache,
} from '../src/services/firebaseHybridClient';
import type { FirebaseUserConfig, RoutingPolicyConfig } from '../src/types';

const TEST_FIREBASE_CFG: FirebaseUserConfig = {
  apiKey: 'AIzaSyTestExampleKeyForUnitTest123456',
  authDomain: 'hybrid-studio-test.firebaseapp.com',
  projectId: 'hybrid-studio-test',
  appId: '1:1234567890:web:abc123def456',
  appCheckDebugToken: 'debug-token-for-unit-test',
  enableRemoteConfig: false,
  enableFirestoreTelemetry: true,
  enableAnonymousAuth: false,
};

const BASE_POLICY: RoutingPolicyConfig = {
  mode: 'prefer_on_device',
  privacyGuardEnabled: true,
  allowCloudFallbackOnOfflineError: true,
  maxLocalTokens: 4096,
  latencyBudgetMs: 1200,
  cloudModel: 'gemini-2.5-flash',
};

describe('firebaseHybridClient', () => {
  beforeEach(() => {
    resetFirebaseBundleCache();
  });

  it('maps policy modes to genuine firebase/ai InferenceMode enum values', () => {
    expect(mapSdkInferenceMode('prefer_on_device')).toBe(InferenceMode.PREFER_ON_DEVICE);
    expect(mapSdkInferenceMode('only_on_device')).toBe(InferenceMode.ONLY_ON_DEVICE);
    expect(mapSdkInferenceMode('only_in_cloud')).toBe(InferenceMode.ONLY_IN_CLOUD);
    expect(mapSdkInferenceMode('prefer_in_cloud')).toBe(InferenceMode.PREFER_IN_CLOUD);
  });

  it('builds valid HybridParams with system instruction for both on-device and cloud', () => {
    const params = buildHybridParams({
      decision: {
        targetBackend: 'firebase-ai-cloud',
        firebaseSdkMode: 'prefer_on_device',
        fallbackPermitted: true,
        reasons: [],
      },
      cloudModel: 'gemini-2.5-flash',
      systemPrompt: 'Be concise.',
    });

    expect(params.mode).toBe(InferenceMode.PREFER_ON_DEVICE);
    expect(params.inCloudParams?.model).toBe('gemini-2.5-flash');
    expect(params.inCloudParams?.systemInstruction).toBe('Be concise.');
    expect(params.onDeviceParams?.createOptions?.initialPrompts?.[0]?.content).toEqual([
      { type: 'text', value: 'Be concise.' },
    ]);
  });

  it('validates Firebase config presence strictly', () => {
    expect(isFirebaseConfigValid(null)).toBe(false);
    expect(isFirebaseConfigValid({ projectId: 'only-id' })).toBe(false);
    expect(isFirebaseConfigValid(TEST_FIREBASE_CFG)).toBe(true);
  });

  it('streams directly from Chrome Built-in AI LanguageModel when available', async () => {
    const chunks: string[] = [];
    const result = await executeHybridPrompt({
      prompt: 'Summarize local notes.',
      policy: BASE_POLICY,
      onChunk: (txt) => chunks.push(txt),
      deps: {
        env: {
          LanguageModel: {
            availability: async () => 'available',
            create: async () => ({
              prompt: async () => 'On-device summary.',
              async *promptStreaming() {
                yield 'On-device ';
                yield 'summary.';
              },
              destroy: vi.fn(),
            }),
          },
          navigator: { onLine: true },
        },
      },
    });

    expect(result.run.backendUsed).toBe('on-device-nano');
    expect(result.run.outputText).toBe('On-device summary.');
    expect(result.run.estimatedCloudCostUsd).toBe(0);
    expect(result.run.savedUsd).toBeGreaterThan(0);
    expect(chunks.length).toBe(2);
  });

  it('initializes Firebase AI + App Check and executes cloud runner with redacted Firestore telemetry', async () => {
    const sdkRunner = vi.fn(async ({ hybridParams, onChunk }) => {
      expect(hybridParams.mode).toBe(InferenceMode.PREFER_ON_DEVICE);
      onChunk?.('Cloud Gemini response.');
      return { text: 'Cloud Gemini response.', ttftMs: 42 };
    });
    const telemetryWriter = vi.fn(async (_fs, payload) => {
      expect(payload.backendUsed).toBe('firebase-ai-cloud');
      expect(payload).not.toHaveProperty('prompt');
    });

    const result = await executeHybridPrompt({
      prompt: 'Analyze public benchmarks for WebGPU vs WASM.',
      policy: BASE_POLICY,
      firebaseConfig: TEST_FIREBASE_CFG,
      deps: {
        env: { navigator: { onLine: true } },
        sdkRunner,
        telemetryWriter,
      },
    });

    expect(sdkRunner).toHaveBeenCalledTimes(1);
    expect(telemetryWriter).toHaveBeenCalledTimes(1);
    expect(result.run.backendUsed).toBe('firebase-ai-cloud');
    expect(result.run.firestoreSynced).toBe(true);
    expect(result.run.appCheckStatus).toContain('Active');
    expect(result.run.outputText).toBe('Cloud Gemini response.');
  });

  it('falls back honestly to Local Evaluator when neither Chrome Nano nor Firebase config is active', async () => {
    const result = await executeHybridPrompt({
      prompt: 'First sentence for evaluation. Second sentence here.',
      policy: BASE_POLICY,
      deps: { env: { navigator: { onLine: true } } },
    });

    expect(result.run.backendUsed).toBe('local-evaluator');
    expect(result.run.isDiagnosticLocalEvaluator).toBe(true);
    expect(result.run.outputText).toContain(
      '[LOCAL DETERMINISTIC EVALUATOR — NO GEMINI NANO OR CLOUD API EXECUTED]'
    );
  });
});
