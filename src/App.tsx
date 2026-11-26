import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Cpu,
  Layers,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { STUDIO_PRESETS } from './data/presets';
import { ArchitecturePanel } from './components/ArchitecturePanel';
import { SetupPanel } from './components/SetupPanel';
import { TelemetryPanel } from './components/TelemetryPanel';
import { probeChromeAICapabilities } from './services/capabilities';
import {
  executeHybridPrompt,
  isFirebaseConfigValid,
  resetFirebaseBundleCache,
} from './services/firebaseHybridClient';
import { resolveHybridRoute } from './services/hybridRouter';
import { classifyPromptSensitivity, redactSensitiveText } from './services/privacyClassifier';
import type {
  ChromeAICapabilities,
  FirebaseUserConfig,
  InferenceModePolicy,
  InferenceRunResult,
  RemotePolicySnapshot,
  RoutingPolicyConfig,
} from './types';

type StudioTab = 'workbench' | 'telemetry' | 'setup' | 'architecture';

const CONFIG_STORAGE_KEY = 'buildhybridai_studio_firebase_cfg_v1';
const RUNS_STORAGE_KEY = 'buildhybridai_studio_runs_v1';

const EMPTY_FIREBASE_CONFIG: FirebaseUserConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: '',
  appCheckSiteKey: '',
  appCheckDebugToken: '',
  enableAnonymousAuth: false,
  enableFirestoreTelemetry: false,
  enableRemoteConfig: true,
};

function loadStoredConfig(): FirebaseUserConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return EMPTY_FIREBASE_CONFIG;
    return { ...EMPTY_FIREBASE_CONFIG, ...(JSON.parse(raw) as Partial<FirebaseUserConfig>) };
  } catch {
    return EMPTY_FIREBASE_CONFIG;
  }
}

function loadStoredRuns(): InferenceRunResult[] {
  try {
    const raw = localStorage.getItem(RUNS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as InferenceRunResult[]) : [];
  } catch {
    return [];
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('workbench');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(STUDIO_PRESETS[0].id);
  const [systemPrompt, setSystemPrompt] = useState<string>(STUDIO_PRESETS[0].systemPrompt);
  const [prompt, setPrompt] = useState<string>(STUDIO_PRESETS[0].prompt);
  const [markConfidential, setMarkConfidential] = useState<boolean>(
    STUDIO_PRESETS[0].markConfidential
  );
  const [hasMultimodalInput, setHasMultimodalInput] = useState<boolean>(
    STUDIO_PRESETS[0].hasMultimodalInput
  );
  const [mode, setMode] = useState<InferenceModePolicy>(STUDIO_PRESETS[0].recommendedMode);
  const [privacyGuardEnabled, setPrivacyGuardEnabled] = useState<boolean>(true);
  const [allowCloudFallback, setAllowCloudFallback] = useState<boolean>(true);
  const [cloudModel, setCloudModel] = useState<string>('gemini-2.5-flash');
  const [maxLocalTokens, setMaxLocalTokens] = useState<number>(4096);

  const [firebaseConfig, setFirebaseConfig] = useState<FirebaseUserConfig>(loadStoredConfig);
  const [capabilities, setCapabilities] = useState<ChromeAICapabilities | null>(null);
  const [remotePolicy, setRemotePolicy] = useState<RemotePolicySnapshot | null>(null);
  const [runs, setRuns] = useState<InferenceRunResult[]>(loadStoredRuns);

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [streamPreview, setStreamPreview] = useState<string>('');
  const [lastRun, setLastRun] = useState<InferenceRunResult | null>(null);

  const refreshCapabilities = async () => {
    const caps = await probeChromeAICapabilities();
    setCapabilities(caps);
  };

  useEffect(() => {
    let active = true;
    const syncCapabilities = () => {
      void probeChromeAICapabilities().then((caps) => {
        if (active) {
          setCapabilities(caps);
        }
      });
    };
    syncCapabilities();
    window.addEventListener('online', syncCapabilities);
    window.addEventListener('offline', syncCapabilities);
    return () => {
      active = false;
      window.removeEventListener('online', syncCapabilities);
      window.removeEventListener('offline', syncCapabilities);
    };
  }, []);

  const handleSaveConfig = (next: FirebaseUserConfig) => {
    setFirebaseConfig(next);
    resetFirebaseBundleCache();
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const handleResetConfig = () => {
    handleSaveConfig(EMPTY_FIREBASE_CONFIG);
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = STUDIO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setSystemPrompt(preset.systemPrompt);
    setPrompt(preset.prompt);
    setMarkConfidential(preset.markConfidential);
    setHasMultimodalInput(preset.hasMultimodalInput);
    setMode(preset.recommendedMode);
  };

  const policy: RoutingPolicyConfig = useMemo(
    () => ({
      mode,
      privacyGuardEnabled,
      allowCloudFallbackOnOfflineError: allowCloudFallback,
      maxLocalTokens,
      latencyBudgetMs: 1200,
      cloudModel,
    }),
    [mode, privacyGuardEnabled, allowCloudFallback, maxLocalTokens, cloudModel]
  );

  const sensitivity = useMemo(
    () =>
      classifyPromptSensitivity({
        prompt,
        systemPrompt,
        markConfidential,
        hasMultimodalInput,
        maxLocalTokens,
      }),
    [prompt, systemPrompt, markConfidential, hasMultimodalInput, maxLocalTokens]
  );

  const firebaseConfigured = isFirebaseConfigValid(firebaseConfig);

  const previewDecision = useMemo(() => {
    const fallbackCaps: ChromeAICapabilities = capabilities ?? {
      languageModelApi: 'none',
      status: 'unavailable',
      summarizerAvailable: false,
      translatorAvailable: false,
      languageDetectorAvailable: false,
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      hasWebGpu: false,
      probedAt: new Date().toISOString(),
    };
    return resolveHybridRoute({
      capabilities: fallbackCaps,
      sensitivity,
      policy,
      firebaseConfigured,
    });
  }, [capabilities, sensitivity, policy, firebaseConfigured]);

  const handleRedactPii = () => {
    const res = redactSensitiveText(prompt);
    setPrompt(res.redactedText);
    setMarkConfidential(false);
  };

  const handleRunInference = async () => {
    if (!prompt.trim() || isRunning) return;
    setIsRunning(true);
    setStreamPreview('');
    try {
      const result = await executeHybridPrompt({
        prompt,
        systemPrompt,
        markConfidential,
        hasMultimodalInput,
        policy,
        firebaseConfig,
        onChunk: (text) => setStreamPreview(text),
      });
      setCapabilities(result.capabilities);
      if (result.remotePolicy) {
        setRemotePolicy(result.remotePolicy);
        setMaxLocalTokens(result.remotePolicy.maxLocalTokens);
        setCloudModel(result.remotePolicy.cloudModel);
      }
      setLastRun(result.run);
      setStreamPreview(result.run.outputText);
      setRuns((prev) => {
        const updated = [result.run, ...prev].slice(0, 50);
        try {
          localStorage.setItem(RUNS_STORAGE_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });
    } finally {
      setIsRunning(false);
    }
  };

  const handleClearRuns = () => {
    setRuns([]);
    setLastRun(null);
    setStreamPreview('');
    try {
      localStorage.removeItem(RUNS_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <div className="studio-shell">
      <header className="topbar">
        <div className="brand">
          <img src="./icon.svg" alt="BuildHybridAI Studio" className="brand-logo" />
          <div>
            <h1>BuildHybridAI Studio</h1>
            <p>Chrome Built-in AI (Gemini Nano) + Firebase AI Logic Hybrid Router</p>
          </div>
        </div>

        <div className="status-pills">
          <span className={`pill ${capabilities?.status === 'available' ? 'ok' : 'warn'}`}>
            <Cpu size={13} />
            Nano: {capabilities?.status ?? 'probing'}
          </span>
          <span className={`pill ${firebaseConfigured ? 'ok' : 'info'}`}>
            <Sparkles size={13} />
            Firebase AI: {firebaseConfigured ? 'Configured' : 'Setup Optional'}
          </span>
          <span className={`pill ${capabilities?.online ?? true ? 'ok' : 'danger'}`}>
            {capabilities?.online ?? true ? <Wifi size={13} /> : <WifiOff size={13} />}
            {capabilities?.online ?? true ? 'Online' : 'Offline'}
          </span>
          <span className={`pill ${privacyGuardEnabled ? 'ok' : 'warn'}`}>
            <Lock size={13} />
            Privacy Guard: {privacyGuardEnabled ? 'ON' : 'OFF'}
          </span>
        </div>
      </header>

      <nav className="nav-tabs" aria-label="Studio navigation">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'workbench' ? 'active' : ''}`}
          onClick={() => setActiveTab('workbench')}
        >
          <Sparkles size={15} /> Hybrid Workbench
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'telemetry' ? 'active' : ''}`}
          onClick={() => setActiveTab('telemetry')}
        >
          <Activity size={15} /> Telemetry &amp; Comparator ({runs.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'setup' ? 'active' : ''}`}
          onClick={() => setActiveTab('setup')}
        >
          <Wrench size={15} /> Firebase &amp; Chrome Setup
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'architecture' ? 'active' : ''}`}
          onClick={() => setActiveTab('architecture')}
        >
          <Layers size={15} /> Architecture
        </button>
      </nav>

      {activeTab === 'workbench' && (
        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                <ShieldCheck size={18} color="#fbbf24" />
                Prompt Workbench &amp; Policy Controls
              </h2>
              <span className="pill info">{sensitivity.estimatedTokens} est. tokens</span>
            </div>

            <div className="preset-row">
              {STUDIO_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`preset-card ${selectedPresetId === preset.id ? 'selected' : ''}`}
                  onClick={() => handleSelectPreset(preset.id)}
                >
                  <div className="preset-card-title">{preset.title}</div>
                  <div className="preset-card-badge">{preset.badge}</div>
                </button>
              ))}
            </div>

            <label className="field-label" htmlFor="system-prompt-input">
              System Instruction
            </label>
            <input
              id="system-prompt-input"
              className="input"
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
            />

            <label className="field-label" htmlFor="prompt-input">
              Prompt Input
            </label>
            <textarea
              id="prompt-input"
              className="textarea"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Enter prompt or select a preset above..."
            />

            <div className="controls-row">
              <div style={{ flex: '1 1 220px' }}>
                <label className="field-label" htmlFor="inference-mode-select" style={{ marginTop: 0 }}>
                  Hybrid Inference Mode
                </label>
                <select
                  id="inference-mode-select"
                  className="select"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as InferenceModePolicy)}
                >
                  <option value="privacy_guarded_hybrid">Privacy-Guarded Hybrid (Auto)</option>
                  <option value="prefer_on_device">PREFER_ON_DEVICE (Nano -&gt; Cloud)</option>
                  <option value="prefer_in_cloud">PREFER_IN_CLOUD (Cloud -&gt; Nano)</option>
                  <option value="only_on_device">ONLY_ON_DEVICE (Strict Local)</option>
                  <option value="only_in_cloud">ONLY_IN_CLOUD (Firebase Cloud)</option>
                </select>
              </div>

              <label className="toggle-chip">
                <input
                  type="checkbox"
                  checked={privacyGuardEnabled}
                  onChange={(e) => setPrivacyGuardEnabled(e.target.checked)}
                />
                Privacy Guard (Block PII Cloud Upload)
              </label>

              <label className="toggle-chip">
                <input
                  type="checkbox"
                  checked={markConfidential}
                  onChange={(e) => setMarkConfidential(e.target.checked)}
                />
                Confidential Note
              </label>

              <label className="toggle-chip">
                <input
                  type="checkbox"
                  checked={hasMultimodalInput}
                  onChange={(e) => setHasMultimodalInput(e.target.checked)}
                />
                Multimodal Context
              </label>

              <label className="toggle-chip">
                <input
                  type="checkbox"
                  checked={allowCloudFallback}
                  onChange={(e) => setAllowCloudFallback(e.target.checked)}
                />
                Allow Cloud Fallback
              </label>
            </div>

            <div
              className={`privacy-banner ${sensitivity.hasSensitiveData ? 'sensitive' : 'safe'}`}
              role="status"
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div>
                  {sensitivity.hasSensitiveData ? (
                    <ShieldAlert size={15} style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--rose)' }} />
                  ) : (
                    <ShieldCheck size={15} style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--emerald)' }} />
                  )}
                  <strong>Classifier: {sensitivity.classification}</strong>
                </div>
                {sensitivity.hasSensitiveData && (
                  <button type="button" className="btn btn-secondary" onClick={handleRedactPii}>
                    Redact PII for Cloud Safety
                  </button>
                )}
              </div>
              <ul className="reason-list">
                {sensitivity.reasons.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            </div>

            <div className="controls-row" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleRunInference}
                disabled={isRunning || !prompt.trim()}
              >
                <Play size={15} />
                {isRunning ? 'Executing Hybrid Route...' : 'Run Hybrid Inference'}
              </button>
              <span className="muted" style={{ fontSize: '0.8rem' }}>
                Predicted target: <strong>{previewDecision.targetBackend}</strong> (SDK mode:{' '}
                <code>{previewDecision.firebaseSdkMode}</code>)
              </span>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Activity size={18} color="#22d3ee" />
                Execution Output &amp; Routing Trace
              </h2>
              {lastRun && (
                <span
                  className={`pill ${
                    lastRun.backendUsed === 'on-device-nano'
                      ? 'ok'
                      : lastRun.backendUsed === 'firebase-ai-cloud'
                        ? 'info'
                        : lastRun.backendUsed === 'blocked-by-policy'
                          ? 'danger'
                          : 'warn'
                  }`}
                >
                  {lastRun.modelLabel}
                </span>
              )}
            </div>

            <div className="output-box" aria-live="polite">
              {streamPreview ||
                'Ready. Click "Run Hybrid Inference" to probe Chrome Built-in AI, evaluate privacy rules, and route via Firebase AI Logic.'}
            </div>

            <div className="privacy-banner" style={{ marginTop: 12 }}>
              <strong>Routing Decision Trace</strong>
              <ul className="reason-list">
                {(lastRun?.decisionReasons ?? previewDecision.reasons).map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            </div>

            {lastRun && (
              <div className="metrics-grid" style={{ marginTop: 12, marginBottom: 0 }}>
                <div className="metric-tile">
                  <div className="metric-label">TTFT / Total</div>
                  <div className="metric-value" style={{ fontSize: '0.98rem' }}>
                    {lastRun.ttftMs}ms / {lastRun.totalLatencyMs}ms
                  </div>
                </div>
                <div className="metric-tile">
                  <div className="metric-label">Throughput</div>
                  <div className="metric-value" style={{ fontSize: '0.98rem' }}>
                    {lastRun.tokensPerSec} tok/s
                  </div>
                </div>
                <div className="metric-tile">
                  <div className="metric-label">App Check</div>
                  <div className="metric-value" style={{ fontSize: '0.82rem' }}>
                    {lastRun.appCheckStatus}
                  </div>
                </div>
                <div className="metric-tile">
                  <div className="metric-label">Firestore Sync</div>
                  <div className="metric-value" style={{ fontSize: '0.82rem' }}>
                    {lastRun.firestoreSynced ? 'Synced (redacted)' : 'Local only'}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'telemetry' && (
        <TelemetryPanel runs={runs} onClearRuns={handleClearRuns} />
      )}

      {activeTab === 'setup' && (
        <SetupPanel
          config={firebaseConfig}
          onChangeConfig={handleSaveConfig}
          onResetConfig={handleResetConfig}
          capabilities={capabilities}
          onReprobe={() => void refreshCapabilities()}
          remotePolicy={remotePolicy}
        />
      )}

      {activeTab === 'architecture' && <ArchitecturePanel />}
    </div>
  );
}

export default App;
