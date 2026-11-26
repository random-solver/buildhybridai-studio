import type { InferenceRunResult, TelemetrySummary } from '../types';

// Approximate Gemini 2.5 Flash public text token reference rates (USD per 1M tokens)
const CLOUD_INPUT_RATE_PER_1M = 0.15;
const CLOUD_OUTPUT_RATE_PER_1M = 0.60;

export function estimateCloudCostUsd(inputTokens: number, outputTokens: number): number {
  const cost =
    (Math.max(0, inputTokens) / 1_000_000) * CLOUD_INPUT_RATE_PER_1M +
    (Math.max(0, outputTokens) / 1_000_000) * CLOUD_OUTPUT_RATE_PER_1M;
  return Number(cost.toFixed(6));
}

export function summarizeTelemetry(runs: InferenceRunResult[]): TelemetrySummary {
  let onDeviceRuns = 0;
  let cloudRuns = 0;
  let localEvaluatorRuns = 0;
  let blockedRuns = 0;
  let piiProtectedCount = 0;
  let onDeviceLatencySum = 0;
  let cloudLatencySum = 0;
  let onDeviceTtftSum = 0;
  let cloudTtftSum = 0;
  let totalTokensProcessed = 0;
  let totalCloudSpendUsd = 0;
  let totalEstimatedSavingsUsd = 0;

  for (const r of runs) {
    totalTokensProcessed += r.inputTokens + r.outputTokens;
    if (r.cloudBlockedForPrivacy) {
      piiProtectedCount += 1;
    }
    if (r.backendUsed === 'on-device-nano') {
      onDeviceRuns += 1;
      onDeviceLatencySum += r.totalLatencyMs;
      onDeviceTtftSum += r.ttftMs;
      totalEstimatedSavingsUsd += r.savedUsd;
    } else if (r.backendUsed === 'firebase-ai-cloud') {
      cloudRuns += 1;
      cloudLatencySum += r.totalLatencyMs;
      cloudTtftSum += r.ttftMs;
      totalCloudSpendUsd += r.estimatedCloudCostUsd;
    } else if (r.backendUsed === 'local-evaluator') {
      localEvaluatorRuns += 1;
    } else if (r.backendUsed === 'blocked-by-policy') {
      blockedRuns += 1;
    }
  }

  return {
    totalRuns: runs.length,
    onDeviceRuns,
    cloudRuns,
    localEvaluatorRuns,
    blockedRuns,
    piiProtectedCount,
    avgOnDeviceLatencyMs: onDeviceRuns > 0 ? Math.round(onDeviceLatencySum / onDeviceRuns) : 0,
    avgCloudLatencyMs: cloudRuns > 0 ? Math.round(cloudLatencySum / cloudRuns) : 0,
    avgOnDeviceTtftMs: onDeviceRuns > 0 ? Math.round(onDeviceTtftSum / onDeviceRuns) : 0,
    avgCloudTtftMs: cloudRuns > 0 ? Math.round(cloudTtftSum / cloudRuns) : 0,
    totalTokensProcessed,
    totalCloudSpendUsd: Number(totalCloudSpendUsd.toFixed(6)),
    totalEstimatedSavingsUsd: Number(totalEstimatedSavingsUsd.toFixed(6)),
  };
}

export function exportTelemetryJson(runs: InferenceRunResult[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      summary: summarizeTelemetry(runs),
      runs: runs.map((r) => ({
        id: r.id,
        timestamp: r.timestamp,
        modePolicy: r.modePolicy,
        backendUsed: r.backendUsed,
        modelLabel: r.modelLabel,
        sensitivityClass: r.sensitivityClass,
        cloudBlockedForPrivacy: r.cloudBlockedForPrivacy,
        ttftMs: r.ttftMs,
        totalLatencyMs: r.totalLatencyMs,
        inputTokens: r.inputTokens,
        outputTokens: r.outputTokens,
        tokensPerSec: r.tokensPerSec,
        estimatedCloudCostUsd: r.estimatedCloudCostUsd,
        savedUsd: r.savedUsd,
      })),
    },
    null,
    2
  );
}
