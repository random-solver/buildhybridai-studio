import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  type AI,
  type HybridParams,
} from 'firebase/ai';
import {
  CustomProvider,
  initializeAppCheck,
  ReCaptchaV3Provider,
  type AppCheck,
} from 'firebase/app-check';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { addDoc, collection, getFirestore, serverTimestamp, type Firestore } from 'firebase/firestore';
import {
  fetchAndActivate,
  getBoolean,
  getNumber,
  getRemoteConfig,
  getString,
  isSupported as isRemoteConfigSupported,
} from 'firebase/remote-config';
import type {
  ChromeAICapabilities,
  FirebaseUserConfig,
  InferenceRunResult,
  RemotePolicySnapshot,
  RoutingDecision,
  RoutingPolicyConfig,
} from '../types';
import {
  getBrowserEnvironment,
  probeChromeAICapabilities,
  type CapabilityEnvironment,
} from './capabilities';
import { resolveHybridRoute } from './hybridRouter';
import { runLocalEvaluator } from './localEvaluator';
import { classifyPromptSensitivity, estimateTokens } from './privacyClassifier';
import { estimateCloudCostUsd } from './telemetry';

export interface FirebaseServiceBundle {
  app: FirebaseApp;
  ai: AI;
  appCheck?: AppCheck;
  appCheckStatus: string;
  firestore?: Firestore;
  remotePolicy: RemotePolicySnapshot;
}

export interface HybridExecutionDependencies {
  env?: CapabilityEnvironment;
  sdkRunner?: (params: {
    ai: AI;
    hybridParams: HybridParams;
    prompt: string;
    onChunk?: (accumulatedText: string) => void;
  }) => Promise<{ text: string; ttftMs: number }>;
  telemetryWriter?: (
    firestore: Firestore,
    payload: Record<string, unknown>
  ) => Promise<void>;
}

const DEFAULT_REMOTE_POLICY: RemotePolicySnapshot = {
  source: 'local-defaults',
  maxLocalTokens: 4096,
  cloudModel: 'gemini-2.5-flash',
  privacyGuardDefault: true,
  fetchedAt: new Date().toISOString(),
};

export function isFirebaseConfigValid(config?: Partial<FirebaseUserConfig> | null): config is FirebaseUserConfig {
  if (!config) return false;
  return Boolean(
    config.apiKey?.trim() &&
      config.authDomain?.trim() &&
      config.projectId?.trim() &&
      config.appId?.trim()
  );
}

export function mapSdkInferenceMode(
  mode: RoutingDecision['firebaseSdkMode']
): InferenceMode {
  switch (mode) {
    case 'only_on_device':
      return InferenceMode.ONLY_ON_DEVICE;
    case 'only_in_cloud':
      return InferenceMode.ONLY_IN_CLOUD;
    case 'prefer_in_cloud':
      return InferenceMode.PREFER_IN_CLOUD;
    case 'prefer_on_device':
    default:
      return InferenceMode.PREFER_ON_DEVICE;
  }
}

export function buildHybridParams(params: {
  decision: RoutingDecision;
  cloudModel: string;
  systemPrompt?: string;
}): HybridParams {
  const sdkMode = mapSdkInferenceMode(params.decision.firebaseSdkMode);
  const systemInstruction = params.systemPrompt?.trim() || undefined;
  return {
    mode: sdkMode,
    onDeviceParams: systemInstruction
      ? {
          createOptions: {
            initialPrompts: [
              {
                role: 'system',
                content: [{ type: 'text', value: systemInstruction }],
              },
            ],
          },
        }
      : undefined,
    inCloudParams: {
      model: params.cloudModel,
      ...(systemInstruction ? { systemInstruction } : {}),
    },
  };
}

let cachedBundleKey = '';
let cachedBundle: FirebaseServiceBundle | null = null;

export function resetFirebaseBundleCache(): void {
  cachedBundleKey = '';
  cachedBundle = null;
}

export async function initFirebaseServices(
  config: FirebaseUserConfig
): Promise<FirebaseServiceBundle> {
  const key = JSON.stringify({
    apiKey: config.apiKey,
    projectId: config.projectId,
    appId: config.appId,
    appCheckSiteKey: config.appCheckSiteKey ?? '',
    appCheckDebugToken: config.appCheckDebugToken ?? '',
    enableAnonymousAuth: Boolean(config.enableAnonymousAuth),
    enableFirestoreTelemetry: Boolean(config.enableFirestoreTelemetry),
    enableRemoteConfig: Boolean(config.enableRemoteConfig),
  });

  if (cachedBundle && cachedBundleKey === key) {
    return cachedBundle;
  }

  const appName = `hybrid-studio-${config.projectId}`;
  const existing = getApps().find((a) => a.name === appName);
  const app =
    existing ??
    initializeApp(
      {
        apiKey: config.apiKey.trim(),
        authDomain: config.authDomain.trim(),
        projectId: config.projectId.trim(),
        storageBucket: config.storageBucket?.trim() || undefined,
        messagingSenderId: config.messagingSenderId?.trim() || undefined,
        appId: config.appId.trim(),
        measurementId: config.measurementId?.trim() || undefined,
      },
      appName
    );

  // App Check: supports debug token per #BuildHybridAI 2026 rules or ReCaptchaV3Provider
  let appCheck: AppCheck | undefined;
  let appCheckStatus = 'Not initialized (add ReCAPTCHA site key or debug token)';

  if (typeof globalThis !== 'undefined' && config.appCheckDebugToken?.trim()) {
    const g = globalThis as unknown as Record<string, unknown>;
    g.FIREBASE_APPCHECK_DEBUG_TOKEN =
      config.appCheckDebugToken.trim() === 'true'
        ? true
        : config.appCheckDebugToken.trim();
  }

  try {
    if (config.appCheckSiteKey?.trim()) {
      appCheck = initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(config.appCheckSiteKey.trim()),
        isTokenAutoRefreshEnabled: true,
      });
      appCheckStatus = 'Active (ReCaptchaV3Provider)';
    } else if (config.appCheckDebugToken?.trim()) {
      const tokenValue = config.appCheckDebugToken.trim();
      appCheck = initializeAppCheck(app, {
        provider: new CustomProvider({
          getToken: async () => ({
            token: tokenValue,
            expireTimeMillis: Date.now() + 60 * 60 * 1000,
          }),
        }),
        isTokenAutoRefreshEnabled: false,
      });
      appCheckStatus = 'Active (Debug/CustomProvider token)';
    }
  } catch (err) {
    appCheckStatus = `App Check init warning: ${err instanceof Error ? err.message : String(err)}`;
  }

  // Optional Anonymous Auth
  if (config.enableAnonymousAuth) {
    try {
      const auth = getAuth(app);
      if (!auth.currentUser) {
        await signInAnonymously(auth);
      }
    } catch {
      // Non-fatal: Auth may not be enabled on the Firebase project
    }
  }

  // Optional Remote Config
  let remotePolicy: RemotePolicySnapshot = {
    ...DEFAULT_REMOTE_POLICY,
    fetchedAt: new Date().toISOString(),
  };

  if (config.enableRemoteConfig) {
    try {
      const supported = await isRemoteConfigSupported();
      if (supported) {
        const rc = getRemoteConfig(app);
        rc.defaultConfig = {
          max_local_tokens: 4096,
          cloud_model_name: 'gemini-2.5-flash',
          privacy_guard_default: true,
        };
        await fetchAndActivate(rc);
        remotePolicy = {
          source: 'firebase-remote-config',
          maxLocalTokens: getNumber(rc, 'max_local_tokens') || 4096,
          cloudModel: getString(rc, 'cloud_model_name') || 'gemini-2.5-flash',
          privacyGuardDefault: getBoolean(rc, 'privacy_guard_default'),
          fetchedAt: new Date().toISOString(),
        };
      }
    } catch {
      remotePolicy = { ...DEFAULT_REMOTE_POLICY, fetchedAt: new Date().toISOString() };
    }
  }

  // Firebase AI Logic client (GoogleAIBackend)
  const ai = getAI(app, { backend: new GoogleAIBackend() });

  // Optional Firestore telemetry
  const firestore = config.enableFirestoreTelemetry ? getFirestore(app) : undefined;

  cachedBundle = {
    app: existing ? getApp(appName) : app,
    ai,
    appCheck,
    appCheckStatus,
    firestore,
    remotePolicy,
  };
  cachedBundleKey = key;
  return cachedBundle;
}

async function runChromeDirectNano(params: {
  prompt: string;
  systemPrompt?: string;
  env: CapabilityEnvironment;
  onChunk?: (accumulatedText: string) => void;
  signal?: AbortSignal;
}): Promise<{ text: string; ttftMs: number }> {
  const { prompt, systemPrompt, env, onChunk, signal } = params;
  const start = performance.now();
  let ttftMs = 0;

  const session =
    env.LanguageModel && typeof env.LanguageModel.create === 'function'
      ? await env.LanguageModel.create({
          ...(systemPrompt?.trim()
            ? { initialPrompts: [{ role: 'system', content: systemPrompt.trim() }] }
            : {}),
          signal,
        })
      : env.ai?.languageModel
        ? await env.ai.languageModel.create({
            ...(systemPrompt?.trim() ? { systemPrompt: systemPrompt.trim() } : {}),
            signal,
          })
        : null;

  if (!session) {
    throw new Error('Chrome Built-in AI session API unavailable.');
  }

  try {
    if (typeof session.promptStreaming === 'function') {
      const stream = session.promptStreaming(prompt, { signal });
      let fullText = '';
      for await (const chunk of stream) {
        if (ttftMs === 0) {
          ttftMs = Math.max(1, Math.round(performance.now() - start));
        }
        // Handle both incremental chunks and cumulative chunks cleanly
        fullText = chunk.startsWith(fullText) && fullText.length > 0 ? chunk : fullText + chunk;
        onChunk?.(fullText);
      }
      if (ttftMs === 0) ttftMs = Math.max(1, Math.round(performance.now() - start));
      return { text: fullText, ttftMs };
    }

    const text = await session.prompt(prompt, { signal });
    ttftMs = Math.max(1, Math.round(performance.now() - start));
    onChunk?.(text);
    return { text, ttftMs };
  } finally {
    session.destroy?.();
  }
}

async function runFirebaseAiModel(params: {
  ai: AI;
  hybridParams: HybridParams;
  prompt: string;
  onChunk?: (accumulatedText: string) => void;
}): Promise<{ text: string; ttftMs: number }> {
  const start = performance.now();
  let ttftMs = 0;
  const model = getGenerativeModel(params.ai, params.hybridParams);
  const streamResult = await model.generateContentStream(params.prompt);
  let accumulated = '';
  for await (const chunk of streamResult.stream) {
    const piece = chunk.text();
    if (piece) {
      if (ttftMs === 0) {
        ttftMs = Math.max(1, Math.round(performance.now() - start));
      }
      accumulated += piece;
      params.onChunk?.(accumulated);
    }
  }
  const finalResponse = await streamResult.response;
  const finalText = accumulated || finalResponse.text();
  if (ttftMs === 0) ttftMs = Math.max(1, Math.round(performance.now() - start));
  return { text: finalText, ttftMs };
}

export async function executeHybridPrompt(params: {
  prompt: string;
  systemPrompt?: string;
  markConfidential?: boolean;
  hasMultimodalInput?: boolean;
  policy: RoutingPolicyConfig;
  firebaseConfig?: FirebaseUserConfig | null;
  onChunk?: (accumulatedText: string) => void;
  signal?: AbortSignal;
  deps?: HybridExecutionDependencies;
}): Promise<{
  run: InferenceRunResult;
  capabilities: ChromeAICapabilities;
  decision: RoutingDecision;
  remotePolicy?: RemotePolicySnapshot;
}> {
  const env = params.deps?.env ?? getBrowserEnvironment();
  const capabilities = await probeChromeAICapabilities(env);
  const firebaseConfigured = isFirebaseConfigValid(params.firebaseConfig);

  let bundle: FirebaseServiceBundle | null = null;
  if (firebaseConfigured && params.firebaseConfig) {
    bundle = await initFirebaseServices(params.firebaseConfig);
  }

  const sensitivity = classifyPromptSensitivity({
    prompt: params.prompt,
    systemPrompt: params.systemPrompt,
    markConfidential: params.markConfidential,
    hasMultimodalInput: params.hasMultimodalInput,
    maxLocalTokens: bundle?.remotePolicy.maxLocalTokens ?? params.policy.maxLocalTokens,
  });

  const decision = resolveHybridRoute({
    capabilities,
    sensitivity,
    policy: params.policy,
    firebaseConfigured,
  });

  const start = performance.now();
  const inputTokens = estimateTokens(`${params.systemPrompt ?? ''}\n${params.prompt}`);
  const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const promptPreview =
    sensitivity.hasSensitiveData
      ? '[Redacted preview — sensitive input kept local]'
      : params.prompt.trim().slice(0, 72);

  if (decision.targetBackend === 'blocked-by-policy') {
    const totalLatencyMs = Math.max(1, Math.round(performance.now() - start));
    return {
      capabilities,
      decision,
      remotePolicy: bundle?.remotePolicy,
      run: {
        id: runId,
        timestamp: new Date().toISOString(),
        promptPreview,
        modePolicy: params.policy.mode,
        backendUsed: 'blocked-by-policy',
        modelLabel: 'Policy Blocked',
        isDiagnosticLocalEvaluator: false,
        sensitivityClass: sensitivity.classification,
        piiDetectedCount: sensitivity.signals.length,
        cloudBlockedForPrivacy: true,
        ttftMs: totalLatencyMs,
        totalLatencyMs,
        inputTokens,
        outputTokens: 0,
        tokensPerSec: 0,
        estimatedCloudCostUsd: 0,
        savedUsd: 0,
        outputText: decision.blockedReason ?? 'Blocked by privacy policy.',
        decisionReasons: decision.reasons,
        appCheckStatus: bundle?.appCheckStatus ?? 'Not configured',
        firestoreSynced: false,
      },
    };
  }

  let outputText = '';
  let ttftMs = 0;
  let actualBackend = decision.targetBackend;
  let modelLabel = 'Local Deterministic Evaluator';
  let errorMessage: string | undefined;

  try {
    if (decision.targetBackend === 'on-device-nano') {
      if (bundle?.ai && params.deps?.sdkRunner) {
        const hybridParams = buildHybridParams({
          decision,
          cloudModel: params.policy.cloudModel,
          systemPrompt: params.systemPrompt,
        });
        const res = await params.deps.sdkRunner({
          ai: bundle.ai,
          hybridParams,
          prompt: params.prompt,
          onChunk: params.onChunk,
        });
        outputText = res.text;
        ttftMs = res.ttftMs;
        modelLabel = 'Chrome Gemini Nano (via Firebase AI Logic)';
      } else if (capabilities.languageModelApi !== 'none') {
        const res = await runChromeDirectNano({
          prompt: params.prompt,
          systemPrompt: params.systemPrompt,
          env,
          onChunk: params.onChunk,
          signal: params.signal,
        });
        outputText = res.text;
        ttftMs = res.ttftMs;
        modelLabel = 'Chrome Built-in AI (Gemini Nano)';
      } else if (bundle?.ai) {
        const hybridParams = buildHybridParams({
          decision,
          cloudModel: params.policy.cloudModel,
          systemPrompt: params.systemPrompt,
        });
        const res = await runFirebaseAiModel({
          ai: bundle.ai,
          hybridParams,
          prompt: params.prompt,
          onChunk: params.onChunk,
        });
        outputText = res.text;
        ttftMs = res.ttftMs;
        modelLabel = 'Chrome Gemini Nano (via Firebase AI Logic)';
      }
    } else if (decision.targetBackend === 'firebase-ai-cloud' && bundle?.ai) {
      const hybridParams = buildHybridParams({
        decision,
        cloudModel: params.policy.cloudModel,
        systemPrompt: params.systemPrompt,
      });
      const runner = params.deps?.sdkRunner ?? runFirebaseAiModel;
      const res = await runner({
        ai: bundle.ai,
        hybridParams,
        prompt: params.prompt,
        onChunk: params.onChunk,
      });
      outputText = res.text;
      ttftMs = res.ttftMs;
      modelLabel = `Firebase AI Logic (${params.policy.cloudModel})`;
    } else {
      const evalRes = runLocalEvaluator({
        prompt: params.prompt,
        systemPrompt: params.systemPrompt,
        capabilities,
        sensitivity,
        decision,
        firebaseConfigured,
      });
      outputText = evalRes.outputText;
      ttftMs = Math.max(1, Math.round(performance.now() - start));
      actualBackend = 'local-evaluator';
      modelLabel = 'Local Deterministic Evaluator (No LLM Executed)';
      params.onChunk?.(outputText);
    }
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : String(err);
    // Honest fallback diagnostic instead of silent failure
    const evalRes = runLocalEvaluator({
      prompt: params.prompt,
      systemPrompt: params.systemPrompt,
      capabilities,
      sensitivity,
      decision,
      firebaseConfigured,
    });
    outputText = `[RUNTIME EXECUTION FALLBACK NOTICE: ${errorMessage}]\n\n${evalRes.outputText}`;
    ttftMs = Math.max(1, Math.round(performance.now() - start));
    actualBackend = 'local-evaluator';
    modelLabel = 'Local Evaluator (After SDK/Browser Error)';
    params.onChunk?.(outputText);
  }

  const totalLatencyMs = Math.max(1, Math.round(performance.now() - start));
  const outputTokens = estimateTokens(outputText);
  const tokensPerSec = Number(((outputTokens / Math.max(1, totalLatencyMs)) * 1000).toFixed(1));
  const theoreticalCloudCost = estimateCloudCostUsd(inputTokens, outputTokens);
  const isCloud = actualBackend === 'firebase-ai-cloud';
  const isNano = actualBackend === 'on-device-nano';

  let firestoreSynced = false;
  if (bundle?.firestore && params.firebaseConfig?.enableFirestoreTelemetry) {
    const telemetryPayload = {
      runId,
      modePolicy: params.policy.mode,
      backendUsed: actualBackend,
      modelLabel,
      sensitivityClass: sensitivity.classification,
      cloudBlockedForPrivacy: sensitivity.hasSensitiveData && params.policy.privacyGuardEnabled,
      ttftMs,
      totalLatencyMs,
      inputTokens,
      outputTokens,
      tokensPerSec,
      createdAt: serverTimestamp(),
    };
    try {
      if (params.deps?.telemetryWriter) {
        await params.deps.telemetryWriter(bundle.firestore, telemetryPayload);
      } else {
        await addDoc(collection(bundle.firestore, 'hybrid_telemetry'), telemetryPayload);
      }
      firestoreSynced = true;
    } catch {
      firestoreSynced = false;
    }
  }

  return {
    capabilities,
    decision,
    remotePolicy: bundle?.remotePolicy,
    run: {
      id: runId,
      timestamp: new Date().toISOString(),
      promptPreview,
      modePolicy: params.policy.mode,
      backendUsed: actualBackend,
      modelLabel,
      isDiagnosticLocalEvaluator: actualBackend === 'local-evaluator',
      sensitivityClass: sensitivity.classification,
      piiDetectedCount: sensitivity.signals.length,
      cloudBlockedForPrivacy: sensitivity.hasSensitiveData && params.policy.privacyGuardEnabled,
      ttftMs,
      totalLatencyMs,
      inputTokens,
      outputTokens,
      tokensPerSec,
      estimatedCloudCostUsd: isCloud ? theoreticalCloudCost : 0,
      savedUsd: isNano ? theoreticalCloudCost : 0,
      outputText,
      decisionReasons: decision.reasons,
      appCheckStatus: bundle?.appCheckStatus ?? 'Not configured',
      firestoreSynced,
      errorMessage,
    },
  };
}
