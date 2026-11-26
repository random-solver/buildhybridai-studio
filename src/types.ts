export type InferenceModePolicy =
  | 'privacy_guarded_hybrid'
  | 'prefer_on_device'
  | 'prefer_in_cloud'
  | 'only_on_device'
  | 'only_in_cloud';

export type NanoAvailabilityStatus =
  | 'available'
  | 'downloadable'
  | 'downloading'
  | 'unavailable';

export interface ChromeAICapabilities {
  languageModelApi: 'standard-global' | 'legacy-window-ai' | 'none';
  status: NanoAvailabilityStatus;
  summarizerAvailable: boolean;
  translatorAvailable: boolean;
  languageDetectorAvailable: boolean;
  defaultTopK?: number;
  maxTopK?: number;
  defaultTemperature?: number;
  maxTemperature?: number;
  online: boolean;
  hasWebGpu: boolean;
  deviceMemoryGb?: number;
  probedAt: string;
}

export type PrivacySignalType =
  | 'EMAIL'
  | 'PHONE'
  | 'SSN'
  | 'CREDIT_CARD'
  | 'SECRET_KEY'
  | 'PRIVATE_KEY_BLOCK'
  | 'SENSITIVE_KEYWORD'
  | 'USER_CONFIDENTIAL_TAG';

export interface PrivacySignal {
  type: PrivacySignalType;
  label: string;
  count: number;
  sampleMasked: string;
}

export type SensitivityClass =
  | 'RESTRICTED_LOCAL'
  | 'SENSITIVE_PII'
  | 'LONG_CONTEXT_CLOUD'
  | 'STANDARD';

export interface SensitivityReport {
  classification: SensitivityClass;
  hasSensitiveData: boolean;
  signals: PrivacySignal[];
  estimatedTokens: number;
  charCount: number;
  requiresMultimodal: boolean;
  exceedsLocalContextBudget: boolean;
  recommendedTarget: 'on-device-nano' | 'firebase-ai-cloud';
  reasons: string[];
}

export type ExecutionBackend =
  | 'on-device-nano'
  | 'firebase-ai-cloud'
  | 'local-evaluator'
  | 'blocked-by-policy';

export interface RoutingPolicyConfig {
  mode: InferenceModePolicy;
  privacyGuardEnabled: boolean;
  allowCloudFallbackOnOfflineError: boolean;
  maxLocalTokens: number;
  latencyBudgetMs: number;
  cloudModel: string;
}

export interface RoutingDecision {
  targetBackend: ExecutionBackend;
  firebaseSdkMode: 'prefer_on_device' | 'prefer_in_cloud' | 'only_on_device' | 'only_in_cloud';
  fallbackPermitted: boolean;
  blockedReason?: string;
  reasons: string[];
}

export interface FirebaseUserConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
  appCheckSiteKey?: string;
  appCheckDebugToken?: string;
  enableAnonymousAuth?: boolean;
  enableFirestoreTelemetry?: boolean;
  enableRemoteConfig?: boolean;
}

export interface RemotePolicySnapshot {
  source: 'firebase-remote-config' | 'local-defaults';
  maxLocalTokens: number;
  cloudModel: string;
  privacyGuardDefault: boolean;
  fetchedAt: string;
}

export interface InferenceRunResult {
  id: string;
  timestamp: string;
  promptPreview: string;
  modePolicy: InferenceModePolicy;
  backendUsed: ExecutionBackend;
  modelLabel: string;
  isDiagnosticLocalEvaluator: boolean;
  sensitivityClass: SensitivityClass;
  piiDetectedCount: number;
  cloudBlockedForPrivacy: boolean;
  ttftMs: number;
  totalLatencyMs: number;
  inputTokens: number;
  outputTokens: number;
  tokensPerSec: number;
  estimatedCloudCostUsd: number;
  savedUsd: number;
  outputText: string;
  decisionReasons: string[];
  appCheckStatus: string;
  firestoreSynced: boolean;
  errorMessage?: string;
}

export interface TelemetrySummary {
  totalRuns: number;
  onDeviceRuns: number;
  cloudRuns: number;
  localEvaluatorRuns: number;
  blockedRuns: number;
  piiProtectedCount: number;
  avgOnDeviceLatencyMs: number;
  avgCloudLatencyMs: number;
  avgOnDeviceTtftMs: number;
  avgCloudTtftMs: number;
  totalTokensProcessed: number;
  totalCloudSpendUsd: number;
  totalEstimatedSavingsUsd: number;
}
