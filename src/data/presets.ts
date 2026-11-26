import type { InferenceModePolicy } from '../types';

export interface StudioPreset {
  id: string;
  title: string;
  badge: string;
  recommendedMode: InferenceModePolicy;
  markConfidential: boolean;
  hasMultimodalInput: boolean;
  systemPrompt: string;
  prompt: string;
  description: string;
}

export const STUDIO_PRESETS: StudioPreset[] = [
  {
    id: 'confidential-clinical-note',
    title: 'Confidential Clinical Note (PII Pin)',
    badge: 'Privacy-Pinned On-Device',
    recommendedMode: 'privacy_guarded_hybrid',
    markConfidential: true,
    hasMultimodalInput: false,
    systemPrompt:
      'You are a clinical documentation assistant. Summarize patient notes into structured SOAP bullet points without adding facts.',
    prompt:
      'Patient ID: P-99421 (Diagnosis: acute migraine, follow-up). Contact: jane.doe@example.org / (415) 555-0199. SSN on intake form: 123-45-6789. Notes: Patient reports 3 days of photophobia, responds well to hydration and rest, no focal neurological deficits.',
    description:
      'Contains email, phone, SSN, and HIPAA/diagnosis markers. Privacy Guard forces 100% on-device execution and blocks cloud upload.',
  },
  {
    id: 'secret-audit-snippet',
    title: 'Local Secret & Config Audit',
    badge: 'Secret Scanner -> Local',
    recommendedMode: 'privacy_guarded_hybrid',
    markConfidential: false,
    hasMultimodalInput: false,
    systemPrompt:
      'Identify leaked credentials or insecure defaults and provide minimal remediation steps.',
    prompt:
      'Review this staging env snippet before commit:\nFIREBASE_KEY=AIzaSyDemoExampleKeyValue123456789012345\nGH_TOKEN=ghp_ExampleSecretToken1234567890abcd\nAPP_ENV=staging',
    description:
      'Detects API key / GitHub token prefixes locally and prevents accidental secret leakage to cloud endpoints.',
  },
  {
    id: 'hybrid-product-brief',
    title: 'Offline-Ready Product Brief',
    badge: 'Prefer On-Device -> Cloud Fallback',
    recommendedMode: 'prefer_on_device',
    markConfidential: false,
    hasMultimodalInput: false,
    systemPrompt:
      'Produce a concise 3-bullet executive summary and 2 concrete next actions.',
    prompt:
      'Our Chrome web extension summarizes technical RFCs locally using Gemini Nano when the browser model is available, and falls back seamlessly to Firebase AI Logic (gemini-2.5-flash) with App Check enforcement for large architectural specs.',
    description:
      'Standard non-sensitive prompt: runs free on-device when Gemini Nano is ready, or falls back to Firebase AI Logic cloud.',
  },
  {
    id: 'long-context-architecture',
    title: 'Long-Context Architecture Review',
    badge: 'Hybrid Cloud Escalation',
    recommendedMode: 'privacy_guarded_hybrid',
    markConfidential: false,
    hasMultimodalInput: true,
    systemPrompt:
      'Analyze multi-region latency, App Check enforcement, and Remote Config rollout safety.',
    prompt:
      'Evaluate a multi-platform hybrid AI topology serving Web (Chrome Built-in AI), Android (AICore Gemini Nano), and iOS (Apple Foundation Models) behind Firebase AI Logic, with Remote Config dynamically adjusting max_local_tokens per model generation and Firestore storing anonymized TTFT/cost telemetry.',
    description:
      'Demonstrates multimodal/complex architecture escalation to Firebase AI Logic cloud when no PII is present.',
  },
];
