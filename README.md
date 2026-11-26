# BuildHybridAI Studio

**Privacy-Aware Hybrid AI Workbench & Chrome Extension** powered by **Chrome Built-in AI (Gemini Nano)** and **Firebase AI Logic** (`firebase/ai`), built for the **#BuildHybridAI 2026** hackathon.

- **Live Web Demo (GitHub Pages):** https://random-solver.github.io/buildhybridai-studio/
- **Source Repository:** https://github.com/random-solver/buildhybridai-studio
- **License:** [Apache License 2.0](./LICENSE)

---

## Overview

BuildHybridAI Studio solves the core trade-off between **privacy/latency/cost** (on-device inference) and **long-context/multimodal capability** (cloud inference) by placing a deterministic client-side **Privacy Classifier** and **Hybrid Policy Router** in front of both Chrome's on-device `LanguageModel` API (Gemini Nano) and Firebase AI Logic (`getAI`, `getGenerativeModel`, `GoogleAIBackend`, `InferenceMode`).

When neither Chrome Built-in AI nor a user-supplied Firebase project configuration is active in the browser, the app falls back transparently to a clearly labeled **Local Deterministic Evaluator** (`[LOCAL DETERMINISTIC EVALUATOR — NO GEMINI NANO OR CLOUD API EXECUTED]`) without fabricating model outputs.

---

## Architecture & Hybrid Routing

```text
Prompt + System Instruction + Policy Controls
                  │
                  ▼
   ┌─────────────────────────────────┐
   │  Client-Side Privacy Classifier │
   │  (Email, Phone, SSN, Luhn Card, │
   │   API Keys, PEM Headers, Tags)  │
   └─────────────────────────────────┘
                  │
                  ▼
   ┌─────────────────────────────────┐
   │      Hybrid Policy Router       │
   │  • privacy_guarded_hybrid       │
   │  • prefer_on_device             │
   │  • prefer_in_cloud              │
   │  • only_on_device               │
   │  • only_in_cloud                │
   └─────────────────────────────────┘
       │                 │                  │
       ▼                 ▼                  ▼
 On-Device Nano    Firebase AI Cloud   Local Evaluator
 (LanguageModel    (getGenerativeModel (Deterministic
  / ONLY_ON_DEVICE) + InferenceMode.*   fallback when
  $0 • Offline)     + App Check)        both inactive)
```

### Key Capabilities

1. **Client-Side Privacy Guard & PII Redaction (`src/services/privacyClassifier.ts`)**
   - Scans prompts locally for emails, phone numbers, US SSNs, Luhn-verified payment cards, API keys/tokens (`AIza...`, `ghp_...`, `sk-...`, Bearer tokens), PEM private key headers, clinical Patient IDs, and sensitive keywords.
   - Classifies prompts as `RESTRICTED_LOCAL`, `SENSITIVE_PII`, `LONG_CONTEXT_CLOUD`, or `STANDARD`.
   - Pins sensitive prompts strictly to on-device execution when **Privacy Guard** is enabled (and blocks `only_in_cloud` uploads of unredacted PII).
   - Provides one-click **Redact PII for Cloud Safety** to scrub entities into placeholders (`[EMAIL_1]`, `[PHONE_1]`, `[SSN_1]`, `[PATIENT_ID_1]`, `[SECRET_KEY_1]`) before cloud escalation.

2. **Genuine Firebase AI Logic Integration (`src/services/firebaseHybridClient.ts`)**
   - Uses `firebase/ai`: `getAI(app, { backend: new GoogleAIBackend() })`, `getGenerativeModel(ai, hybridParams)`, and `InferenceMode` (`PREFER_ON_DEVICE`, `PREFER_IN_CLOUD`, `ONLY_ON_DEVICE`, `ONLY_IN_CLOUD`).
   - Streams responses via `model.generateContentStream(prompt)` and tracks real Time-To-First-Token (`ttftMs`), total latency, and throughput (`tokensPerSec`).
   - Integrates **Firebase Remote Config** (`max_local_tokens`, `cloud_model_name`, `privacy_guard_default`), **Firebase Auth** (optional anonymous auth), and **Cloud Firestore** (redacted telemetry only—raw prompts are never uploaded).

3. **Chrome Built-in AI Probe & MV3 Extension (`src/services/capabilities.ts`, `public/manifest.json`)**
   - Probes standard global `LanguageModel` (`availability()`, `params()`, `create()`) as well as legacy `window.ai.languageModel`, WebGPU (`navigator.gpu`), `deviceMemory`, and online/offline state.
   - Builds both as a static web app (`dist/`) and a Manifest V3 Chrome Extension (`dist-extension/`) supporting popup and `sidePanel`.

4. **Telemetry & Cost Comparator (`src/components/TelemetryPanel.tsx`, `src/services/telemetry.ts`)**
   - Compares on-device vs. cloud TTFT, total latency, estimated cloud spend, and savings from on-device routing, with JSON export.

---

## Firebase App Check & Debug Token Setup

Per **#BuildHybridAI 2026** rules, no production API keys, live GCP secrets, or PII are committed to this repository. All Firebase configuration is entered by the user at runtime in the **Firebase & Chrome Setup** tab and stored only in browser `localStorage`.

### Using an App Check Debug Token (Recommended for Local & Demo Testing)

1. In the Firebase Console, open **App Check** → **Apps** and register a **Debug token** for your web app (or set `true` during local debugging to have the SDK log a generated debug token in the browser console).
2. Open the **Firebase & Chrome Setup** tab in BuildHybridAI Studio.
3. Enter your Firebase Web Config (`apiKey`, `projectId`, `authDomain`, `appId`).
4. Paste your **App Check Debug Token** into **App Check Debug Token** (or enter a ReCAPTCHA v3 site key for production).
5. At initialization (`initFirebaseServices`), the app sets `globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN` and initializes `initializeAppCheck(app, { provider: new CustomProvider(...) })` (or `ReCaptchaV3Provider` when a ReCAPTCHA site key is provided).

### Enabling Chrome Built-in AI (Gemini Nano)

1. Use **Chrome 138+** on desktop.
2. Enable `chrome://flags/#optimization-guide-on-device-model` (`Enabled BypassPerfRequirement`) and `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`.
3. Verify the on-device model is downloaded in `chrome://components` (**Optimization Guide On Device Model**).
4. Click **Re-probe** in the **Firebase & Chrome Setup** tab to confirm `LanguageModel` status is `available`.

---

## Local Development, Verification & Build

### Prerequisites

- Node.js 20+ and npm

### Install & Run

```bash
npm install
npm run dev
```

### Typecheck, Lint, Test & Build

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

### Build as Chrome Extension (Manifest V3)

```bash
npm run build:extension
```

Load the generated `dist-extension/` directory in `chrome://extensions` with **Developer mode** enabled.
