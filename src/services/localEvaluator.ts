import type { ChromeAICapabilities, RoutingDecision, SensitivityReport } from '../types';
import { estimateTokens } from './privacyClassifier';

/**
 * Deterministic Local Evaluator used strictly when neither Chrome Built-in AI (Gemini Nano)
 * nor a live Firebase AI Logic cloud configuration is active in the current browser session.
 * Never fabricates Gemini model outputs; clearly labels output as deterministic local analysis.
 */
export function runLocalEvaluator(params: {
  prompt: string;
  systemPrompt?: string;
  capabilities: ChromeAICapabilities;
  sensitivity: SensitivityReport;
  decision: RoutingDecision;
  firebaseConfigured: boolean;
}): { outputText: string; outputTokens: number } {
  const { prompt, capabilities, sensitivity, decision, firebaseConfigured } = params;
  const trimmed = prompt.trim();
  const sentences = trimmed
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const keyPoints = sentences.slice(0, 4).map((s, idx) => `${idx + 1}. ${s.slice(0, 160)}`);
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;

  const lines: string[] = [
    '[LOCAL DETERMINISTIC EVALUATOR — NO GEMINI NANO OR CLOUD API EXECUTED]',
    '',
    'Why this ran locally without an LLM call:',
    `- Chrome Built-in AI (Prompt API): ${capabilities.status} (API: ${capabilities.languageModelApi})`,
    `- Firebase AI Logic Config: ${firebaseConfigured ? 'Present' : 'Not configured in this browser'}`,
    `- Online Status: ${capabilities.online ? 'Online' : 'Offline'}`,
    `- Router Mode: ${decision.firebaseSdkMode} (${decision.reasons.join(' ')})`,
    '',
    'Deterministic Text & Privacy Analysis:',
    `- Words: ${wordCount} | Characters: ${trimmed.length} | Est. Input Tokens: ~${sensitivity.estimatedTokens}`,
    `- Sensitivity Classification: ${sensitivity.classification}`,
    sensitivity.signals.length > 0
      ? `- Signals Flagged Locally: ${sensitivity.signals.map((s) => `${s.label} x${s.count} (${s.sampleMasked})`).join('; ')}`
      : '- Signals Flagged Locally: None (safe for hybrid cloud fallback when enabled)',
    '',
    'Extractive Summary (First Key Statements):',
    ...(keyPoints.length > 0 ? keyPoints : ['(Empty prompt)']),
    '',
    'Next Steps for Live Model Inference:',
    '1. On-Device Gemini Nano: Use Chrome 138+ with Prompt API enabled (chrome://flags/#prompt-api-for-gemini-nano-multimodal-input & #optimization-guide-on-device-model).',
    '2. Cloud Fallback: Open "Firebase & Chrome Setup", paste your Firebase web config + App Check site key/debug token, and re-run.',
  ];

  const outputText = lines.join('\n');
  return {
    outputText,
    outputTokens: estimateTokens(outputText),
  };
}
