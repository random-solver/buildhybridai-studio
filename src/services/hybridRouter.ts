import type {
  ChromeAICapabilities,
  RoutingDecision,
  RoutingPolicyConfig,
  SensitivityReport,
} from '../types';

export interface RouteInputs {
  capabilities: ChromeAICapabilities;
  sensitivity: SensitivityReport;
  policy: RoutingPolicyConfig;
  firebaseConfigured: boolean;
}

export function resolveHybridRoute(inputs: RouteInputs): RoutingDecision {
  const { capabilities, sensitivity, policy, firebaseConfigured } = inputs;
  const nanoReady = capabilities.status === 'available';
  const online = capabilities.online;
  const cloudReady = firebaseConfigured && online;
  const reasons: string[] = [];

  // Hard Privacy Guard check: if sensitive/restricted data is present and guard is on,
  // cloud inference must never receive raw unredacted text.
  const privacyPinToLocal = policy.privacyGuardEnabled && sensitivity.hasSensitiveData;

  if (privacyPinToLocal) {
    reasons.push(
      `Privacy Guard active: ${sensitivity.classification} detected (${sensitivity.signals.map((s) => s.type).join(', ')}). Cloud upload blocked.`
    );

    if (policy.mode === 'only_in_cloud') {
      return {
        targetBackend: 'blocked-by-policy',
        firebaseSdkMode: 'only_on_device',
        fallbackPermitted: false,
        blockedReason:
          'Cloud-only mode selected, but Privacy Guard blocked unredacted PII/secrets from leaving the device. Click "Redact PII" or switch to On-Device / Hybrid.',
        reasons,
      };
    }

    if (nanoReady) {
      reasons.push('Chrome Built-in AI (Gemini Nano) is available — executing 100% on-device.');
      return {
        targetBackend: 'on-device-nano',
        firebaseSdkMode: 'only_on_device',
        fallbackPermitted: false,
        reasons,
      };
    }

    reasons.push(
      `Chrome Built-in AI status is "${capabilities.status}". Cloud fallback prohibited by Privacy Guard — using clearly-badged Local Evaluator.`
    );
    return {
      targetBackend: 'local-evaluator',
      firebaseSdkMode: 'only_on_device',
      fallbackPermitted: false,
      reasons,
    };
  }

  // Standard policy evaluation (no unredacted PII blocking cloud)
  if (policy.mode === 'only_on_device') {
    reasons.push('Policy set to ONLY_ON_DEVICE.');
    if (nanoReady) {
      reasons.push('Chrome Built-in AI ready — executing locally.');
      return {
        targetBackend: 'on-device-nano',
        firebaseSdkMode: 'only_on_device',
        fallbackPermitted: false,
        reasons,
      };
    }
    reasons.push(
      `On-device model unavailable (${capabilities.status}) and cloud fallback disabled — routing to Local Evaluator diagnostics.`
    );
    return {
      targetBackend: 'local-evaluator',
      firebaseSdkMode: 'only_on_device',
      fallbackPermitted: false,
      reasons,
    };
  }

  if (policy.mode === 'only_in_cloud') {
    reasons.push('Policy set to ONLY_IN_CLOUD.');
    if (!online) {
      reasons.push('Browser is offline; cloud inference unreachable. Routing to Local Evaluator diagnostics.');
      return {
        targetBackend: 'local-evaluator',
        firebaseSdkMode: 'only_in_cloud',
        fallbackPermitted: false,
        reasons,
      };
    }
    if (cloudReady) {
      reasons.push(`Firebase AI Logic configured — executing cloud model (${policy.cloudModel}).`);
      return {
        targetBackend: 'firebase-ai-cloud',
        firebaseSdkMode: 'only_in_cloud',
        fallbackPermitted: false,
        reasons,
      };
    }
    reasons.push('Firebase config not yet provided — routing to Local Evaluator with setup diagnostics.');
    return {
      targetBackend: 'local-evaluator',
      firebaseSdkMode: 'only_in_cloud',
      fallbackPermitted: false,
      reasons,
    };
  }

  if (policy.mode === 'prefer_in_cloud') {
    reasons.push('Policy set to PREFER_IN_CLOUD.');
    if (cloudReady) {
      reasons.push(`Cloud available — routing to Firebase AI Logic (${policy.cloudModel}).`);
      return {
        targetBackend: 'firebase-ai-cloud',
        firebaseSdkMode: 'prefer_in_cloud',
        fallbackPermitted: nanoReady,
        reasons,
      };
    }
    if (nanoReady) {
      reasons.push('Cloud unavailable/unconfigured — falling back on-device to Gemini Nano.');
      return {
        targetBackend: 'on-device-nano',
        firebaseSdkMode: 'prefer_in_cloud',
        fallbackPermitted: false,
        reasons,
      };
    }
    reasons.push('Neither Firebase cloud nor Gemini Nano is active — using Local Evaluator diagnostics.');
    return {
      targetBackend: 'local-evaluator',
      firebaseSdkMode: 'prefer_in_cloud',
      fallbackPermitted: false,
      reasons,
    };
  }

  // prefer_on_device OR privacy_guarded_hybrid
  if (policy.mode === 'privacy_guarded_hybrid') {
    if (sensitivity.exceedsLocalContextBudget || sensitivity.requiresMultimodal) {
      reasons.push(
        `Context (${sensitivity.estimatedTokens} tokens) or multimodal flag favors Firebase AI Logic cloud.`
      );
      if (cloudReady) {
        return {
          targetBackend: 'firebase-ai-cloud',
          firebaseSdkMode: 'prefer_in_cloud',
          fallbackPermitted: nanoReady,
          reasons,
        };
      }
      if (nanoReady) {
        reasons.push('Cloud unavailable — falling back to on-device Gemini Nano.');
        return {
          targetBackend: 'on-device-nano',
          firebaseSdkMode: 'prefer_on_device',
          fallbackPermitted: false,
          reasons,
        };
      }
      reasons.push('Cloud unconfigured & Nano unavailable — using Local Evaluator diagnostics.');
      return {
        targetBackend: 'local-evaluator',
        firebaseSdkMode: 'prefer_in_cloud',
        fallbackPermitted: false,
        reasons,
      };
    }
  }

  // Default prefer_on_device flow
  reasons.push(`Policy (${policy.mode}) prioritizes zero-cost, low-latency on-device execution.`);
  if (nanoReady) {
    reasons.push('Chrome Built-in AI (Gemini Nano) is ready — executing locally.');
    return {
      targetBackend: 'on-device-nano',
      firebaseSdkMode: 'prefer_on_device',
      fallbackPermitted: policy.allowCloudFallbackOnOfflineError && cloudReady,
      reasons,
    };
  }

  if (cloudReady && policy.allowCloudFallbackOnOfflineError) {
    reasons.push(
      `Gemini Nano unavailable (${capabilities.status}) — falling back to Firebase AI Logic Cloud (${policy.cloudModel}).`
    );
    return {
      targetBackend: 'firebase-ai-cloud',
      firebaseSdkMode: 'prefer_on_device',
      fallbackPermitted: false,
      reasons,
    };
  }

  reasons.push(
    `Gemini Nano is "${capabilities.status}" and Firebase Cloud is ${cloudReady ? 'disabled by fallback policy' : 'not configured/offline'}. Running honest Local Evaluator diagnostics.`
  );
  return {
    targetBackend: 'local-evaluator',
    firebaseSdkMode: 'prefer_on_device',
    fallbackPermitted: false,
    reasons,
  };
}
