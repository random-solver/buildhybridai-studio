import React from 'react';
import { CheckCircle2, Cpu, RefreshCw, ShieldCheck, Sliders } from 'lucide-react';
import type { ChromeAICapabilities, FirebaseUserConfig, RemotePolicySnapshot } from '../types';
import { isFirebaseConfigValid } from '../services/firebaseHybridClient';

interface SetupPanelProps {
  config: FirebaseUserConfig;
  onChangeConfig: (next: FirebaseUserConfig) => void;
  onResetConfig: () => void;
  capabilities: ChromeAICapabilities | null;
  onReprobe: () => void;
  remotePolicy: RemotePolicySnapshot | null;
}

export const SetupPanel: React.FC<SetupPanelProps> = ({
  config,
  onChangeConfig,
  onResetConfig,
  capabilities,
  onReprobe,
  remotePolicy,
}) => {
  const configured = isFirebaseConfigValid(config);

  const updateField = <K extends keyof FirebaseUserConfig>(
    key: K,
    value: FirebaseUserConfig[K]
  ) => {
    onChangeConfig({ ...config, [key]: value });
  };

  return (
    <div className="grid-2">
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <ShieldCheck size={18} color="#fbbf24" />
            Firebase AI Logic & App Check Configuration
          </h2>
          <span className={`pill ${configured ? 'ok' : 'warn'}`}>
            {configured ? 'Firebase Ready' : 'Not Configured'}
          </span>
        </div>
        <p className="muted" style={{ fontSize: '0.82rem', marginTop: 0 }}>
          Credentials stay strictly in your browser&apos;s <code>localStorage</code> and are never
          committed or logged. Supports App Check debug tokens per{' '}
          <strong>#BuildHybridAI 2026</strong> rules.
        </p>

        <label className="field-label" htmlFor="fb-api-key">
          Firebase API Key
        </label>
        <input
          id="fb-api-key"
          className="input"
          type="password"
          placeholder="AIzaSy..."
          value={config.apiKey}
          onChange={(e) => updateField('apiKey', e.target.value)}
        />

        <label className="field-label" htmlFor="fb-project-id">
          Project ID
        </label>
        <input
          id="fb-project-id"
          className="input"
          placeholder="my-hybrid-ai-project"
          value={config.projectId}
          onChange={(e) => updateField('projectId', e.target.value)}
        />

        <label className="field-label" htmlFor="fb-auth-domain">
          Auth Domain
        </label>
        <input
          id="fb-auth-domain"
          className="input"
          placeholder="my-hybrid-ai-project.firebaseapp.com"
          value={config.authDomain}
          onChange={(e) => updateField('authDomain', e.target.value)}
        />

        <label className="field-label" htmlFor="fb-app-id">
          App ID
        </label>
        <input
          id="fb-app-id"
          className="input"
          placeholder="1:1234567890:web:abcdef..."
          value={config.appId}
          onChange={(e) => updateField('appId', e.target.value)}
        />

        <label className="field-label" htmlFor="fb-appcheck-key">
          App Check ReCAPTCHA v3 Site Key (optional if using debug token)
        </label>
        <input
          id="fb-appcheck-key"
          className="input"
          placeholder="6Le..."
          value={config.appCheckSiteKey ?? ''}
          onChange={(e) => updateField('appCheckSiteKey', e.target.value)}
        />

        <label className="field-label" htmlFor="fb-appcheck-debug">
          App Check Debug Token (optional — e.g. debug UUID or &quot;true&quot;)
        </label>
        <input
          id="fb-appcheck-debug"
          className="input"
          placeholder="true or debug-token-uuid"
          value={config.appCheckDebugToken ?? ''}
          onChange={(e) => updateField('appCheckDebugToken', e.target.value)}
        />

        <div className="controls-row">
          <label className="toggle-chip">
            <input
              type="checkbox"
              checked={Boolean(config.enableRemoteConfig)}
              onChange={(e) => updateField('enableRemoteConfig', e.target.checked)}
            />
            Remote Config Policy
          </label>
          <label className="toggle-chip">
            <input
              type="checkbox"
              checked={Boolean(config.enableFirestoreTelemetry)}
              onChange={(e) => updateField('enableFirestoreTelemetry', e.target.checked)}
            />
            Firestore Telemetry (Redacted)
          </label>
          <label className="toggle-chip">
            <input
              type="checkbox"
              checked={Boolean(config.enableAnonymousAuth)}
              onChange={(e) => updateField('enableAnonymousAuth', e.target.checked)}
            />
            Anonymous Auth
          </label>
        </div>

        <div className="controls-row" style={{ marginTop: 14 }}>
          <button type="button" className="btn btn-secondary" onClick={onResetConfig}>
            Clear Saved Config
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Cpu size={18} color="#22d3ee" />
            Chrome Built-in AI (Gemini Nano) Diagnostics
          </h2>
          <button type="button" className="btn btn-secondary" onClick={onReprobe}>
            <RefreshCw size={14} /> Re-probe
          </button>
        </div>

        <div className="metrics-grid">
          <div className="metric-tile">
            <div className="metric-label">Prompt API Binding</div>
            <div className="metric-value" style={{ fontSize: '0.95rem' }}>
              {capabilities?.languageModelApi ?? 'probing...'}
            </div>
          </div>
          <div className="metric-tile">
            <div className="metric-label">Gemini Nano Status</div>
            <div className="metric-value" style={{ fontSize: '0.95rem' }}>
              {capabilities?.status ?? 'probing...'}
            </div>
          </div>
          <div className="metric-tile">
            <div className="metric-label">WebGPU / Memory</div>
            <div className="metric-value" style={{ fontSize: '0.95rem' }}>
              {capabilities?.hasWebGpu ? 'WebGPU' : 'No WebGPU'} /{' '}
              {capabilities?.deviceMemoryGb ? `${capabilities.deviceMemoryGb} GB` : 'n/a'}
            </div>
          </div>
          <div className="metric-tile">
            <div className="metric-label">Task APIs</div>
            <div className="metric-value" style={{ fontSize: '0.85rem' }}>
              {[
                capabilities?.summarizerAvailable ? 'Summarizer' : null,
                capabilities?.translatorAvailable ? 'Translator' : null,
                capabilities?.languageDetectorAvailable ? 'Detector' : null,
              ]
                .filter(Boolean)
                .join(', ') || 'Prompt API only'}
            </div>
          </div>
        </div>

        <h3 style={{ fontSize: '0.9rem', margin: '12px 0 8px' }}>
          <Sliders size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Remote Config Policy Snapshot
        </h3>
        <div className="privacy-banner">
          <div>
            Source: <strong>{remotePolicy?.source ?? 'local-defaults'}</strong>
          </div>
          <div>
            <code>max_local_tokens</code>: <strong>{remotePolicy?.maxLocalTokens ?? 4096}</strong> |{' '}
            <code>cloud_model_name</code>:{' '}
            <strong>{remotePolicy?.cloudModel ?? 'gemini-2.5-flash'}</strong>
          </div>
        </div>

        <h3 style={{ fontSize: '0.9rem', margin: '16px 0 8px' }}>
          How to Enable Chrome Built-in AI (Gemini Nano)
        </h3>
        <ul className="reason-list">
          <li>
            <CheckCircle2 size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Use Chrome 138+ desktop (Dev/Canary/Stable with Prompt API Origin Trial or flags).
          </li>
          <li>
            Enable <code>chrome://flags/#optimization-guide-on-device-model</code> (BypassPerfRequirement)
            and <code>chrome://flags/#prompt-api-for-gemini-nano-multimodal-input</code>.
          </li>
          <li>
            Verify model download under <code>chrome://components</code> →{' '}
            <strong>Optimization Guide On Device Model</strong>.
          </li>
          <li>
            To load as a Chrome Extension: run <code>npm run build:extension</code> and load{' '}
            <code>dist-extension/</code> via <code>chrome://extensions</code> (Developer Mode).
          </li>
        </ul>
      </div>
    </div>
  );
};
