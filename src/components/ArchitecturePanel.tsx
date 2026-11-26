import React from 'react';
import { GitBranch, Layers } from 'lucide-react';

export const ArchitecturePanel: React.FC = () => {
  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title">
          <Layers size={18} color="#a78bfa" />
          Hybrid AI Logic Architecture & Runtime SDK Verification
        </h2>
        <span className="pill info">
          <GitBranch size={13} /> Apache-2.0 Open Source
        </span>
      </div>

      <p className="muted" style={{ fontSize: '0.84rem', marginTop: 0 }}>
        BuildHybridAI Studio integrates <strong>Chrome Built-in AI (Gemini Nano)</strong> and{' '}
        <strong>Firebase AI Logic</strong> (<code>firebase/ai</code>) behind a deterministic
        client-side Privacy Classifier and Policy Engine, secured by <strong>App Check</strong> and
        governed by <strong>Remote Config</strong> + redacted <strong>Firestore</strong> telemetry.
      </p>

      <div className="arch-diagram">
        <svg viewBox="0 0 920 310" width="100%" role="img" aria-label="Hybrid AI Studio Architecture">
          <rect x="16" y="95" width="170" height="110" rx="12" fill="#111b30" stroke="#38bdf8" strokeWidth="2" />
          <text x="101" y="132" textAnchor="middle" fill="#f8fafc" fontSize="14" fontWeight="700">
            Studio Workbench
          </text>
          <text x="101" y="154" textAnchor="middle" fill="#94a3b8" fontSize="11">
            Web App + Chrome Ext
          </text>
          <text x="101" y="174" textAnchor="middle" fill="#22d3ee" fontSize="11">
            Prompt + PII Redactor
          </text>

          <line x1="186" y1="150" x2="236" y2="150" stroke="#64748b" strokeWidth="2" />
          <polygon points="236,144 248,150 236,156" fill="#64748b" />

          <rect x="248" y="65" width="215" height="170" rx="12" fill="#111b30" stroke="#fbbf24" strokeWidth="2" />
          <text x="355" y="100" textAnchor="middle" fill="#fbbf24" fontSize="14" fontWeight="700">
            Privacy &amp; Policy Router
          </text>
          <text x="355" y="124" textAnchor="middle" fill="#e2e8f0" fontSize="11">
            1. Luhn / SSN / Key / PII Scan
          </text>
          <text x="355" y="144" textAnchor="middle" fill="#e2e8f0" fontSize="11">
            2. Chrome LanguageModel Probe
          </text>
          <text x="355" y="164" textAnchor="middle" fill="#e2e8f0" fontSize="11">
            3. Remote Config Token Budget
          </text>
          <text x="355" y="186" textAnchor="middle" fill="#34d399" fontSize="11">
            4. InferenceMode Resolution
          </text>

          <line x1="463" y1="105" x2="535" y2="62" stroke="#34d399" strokeWidth="2" />
          <polygon points="532,56 545,56 538,67" fill="#34d399" />

          <line x1="463" y1="150" x2="535" y2="150" stroke="#22d3ee" strokeWidth="2" />
          <polygon points="535,144 547,150 535,156" fill="#22d3ee" />

          <line x1="463" y1="195" x2="535" y2="245" stroke="#fb7185" strokeWidth="2" />
          <polygon points="537,239 545,250 531,249" fill="#fb7185" />

          <rect x="548" y="18" width="345" height="74" rx="12" fill="#0f2321" stroke="#34d399" strokeWidth="2" />
          <text x="720" y="45" textAnchor="middle" fill="#34d399" fontSize="13" fontWeight="700">
            On-Device: Chrome Built-in AI (Gemini Nano)
          </text>
          <text x="720" y="67" textAnchor="middle" fill="#cbd5e1" fontSize="11">
            LanguageModel API / ONLY_ON_DEVICE • $0.00 • Offline &amp; Private
          </text>

          <rect x="548" y="112" width="345" height="82" rx="12" fill="#0d1e33" stroke="#22d3ee" strokeWidth="2" />
          <text x="720" y="139" textAnchor="middle" fill="#22d3ee" fontSize="13" fontWeight="700">
            Cloud: Firebase AI Logic (GoogleAIBackend)
          </text>
          <text x="720" y="159" textAnchor="middle" fill="#cbd5e1" fontSize="11">
            getGenerativeModel(ai, &#123; mode: InferenceMode.* &#125;)
          </text>
          <text x="720" y="177" textAnchor="middle" fill="#fbbf24" fontSize="11">
            Protected by App Check + Optional Firestore Telemetry
          </text>

          <rect x="548" y="214" width="345" height="72" rx="12" fill="#261321" stroke="#fb7185" strokeWidth="2" />
          <text x="720" y="242" textAnchor="middle" fill="#fb7185" fontSize="13" fontWeight="700">
            Diagnostic Fallback: Local Evaluator
          </text>
          <text x="720" y="263" textAnchor="middle" fill="#cbd5e1" fontSize="11">
            Clearly badged when Nano &amp; Firebase config are absent
          </text>
        </svg>
      </div>

      <div className="metrics-grid" style={{ marginTop: 14 }}>
        <div className="metric-tile">
          <div className="metric-label">Runtime Firebase AI Logic</div>
          <div style={{ fontSize: '0.82rem', marginTop: 6 }}>
            <code>getAI</code>, <code>getGenerativeModel</code>, <code>GoogleAIBackend</code>,{' '}
            <code>InferenceMode</code> in <code>src/services/firebaseHybridClient.ts</code>
          </div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">Supporting Firebase Products</div>
          <div style={{ fontSize: '0.82rem', marginTop: 6 }}>
            <code>firebase/app-check</code>, <code>firebase/remote-config</code>,{' '}
            <code>firebase/firestore</code>, <code>firebase/auth</code>
          </div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">Chrome Built-in AI &amp; Extension</div>
          <div style={{ fontSize: '0.82rem', marginTop: 6 }}>
            <code>LanguageModel</code> + legacy <code>window.ai.languageModel</code> + MV3{' '}
            <code>sidePanel</code> &amp; popup build
          </div>
        </div>
      </div>
    </div>
  );
};
