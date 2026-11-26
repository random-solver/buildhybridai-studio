import type { PrivacySignal, SensitivityReport } from '../types';

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const SSN_RE = /\b(?!000|666|9\d{2})\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g;
const CARD_CANDIDATE_RE = /\b(?:\d[ -]*?){13,19}\b/g;
const SECRET_KEY_RE =
  /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|Bearer\s+[A-Za-z0-9._-]{20,})\b/g;
const PRIVATE_KEY_BLOCK_RE = /-----BEGIN\s+(?:RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY-----/g;
const SENSITIVE_KEYWORD_RE =
  /\b(?:ssn|social security|patient\s+id|diagnosis|hipaa|passport|tax\s+return|salary|payroll|confidential|internal\s+only|bank\s+routing|api[_-]?secret)\b/gi;
const PATIENT_ID_RE = /\b(Patient\s+ID\s*:\s*)(?!\[PATIENT_ID_\d+\])([A-Za-z0-9_-]+)\b/gi;
const REDACTED_PLACEHOLDER_RE =
  /\[(?:EMAIL|PHONE|SSN|CARD|SECRET_KEY|PATIENT_ID)_\d+\]|\[REDACTED_PRIVATE_KEY_HEADER\]/;

export function luhnCheck(digitsOnly: string): boolean {
  if (digitsOnly.length < 13 || digitsOnly.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = digitsOnly.length - 1; i >= 0; i--) {
    const ch = digitsOnly[i];
    if (!ch) return false;
    let n = Number.parseInt(ch, 10);
    if (Number.isNaN(n)) return false;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function maskSample(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length <= 6) return '***';
  return `${trimmed.slice(0, 3)}…${trimmed.slice(-2)}`;
}

export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

export function classifyPromptSensitivity(params: {
  prompt: string;
  systemPrompt?: string;
  markConfidential?: boolean;
  hasMultimodalInput?: boolean;
  maxLocalTokens?: number;
}): SensitivityReport {
  const combined = `${params.systemPrompt ?? ''}\n${params.prompt}`.trim();
  const maxLocalTokens = params.maxLocalTokens ?? 4096;
  const estimatedTokens = estimateTokens(combined);
  const charCount = combined.length;
  const requiresMultimodal = Boolean(params.hasMultimodalInput);
  const exceedsLocalContextBudget = estimatedTokens > maxLocalTokens;

  const signals: PrivacySignal[] = [];

  const emails = combined.match(EMAIL_RE) ?? [];
  const firstEmail = emails[0];
  if (firstEmail) {
    signals.push({
      type: 'EMAIL',
      label: 'Email address',
      count: emails.length,
      sampleMasked: maskSample(firstEmail),
    });
  }

  const ssns = combined.match(SSN_RE) ?? [];
  const firstSsn = ssns[0];
  if (firstSsn) {
    signals.push({
      type: 'SSN',
      label: 'US SSN pattern',
      count: ssns.length,
      sampleMasked: '***-**-' + firstSsn.slice(-4),
    });
  }

  const cardCandidates = combined.match(CARD_CANDIDATE_RE) ?? [];
  const validCards = cardCandidates.filter((cand) => luhnCheck(cand.replace(/[\s-]/g, '')));
  const firstCard = validCards[0];
  if (firstCard) {
    const clean = firstCard.replace(/[\s-]/g, '');
    signals.push({
      type: 'CREDIT_CARD',
      label: 'Payment card (Luhn-verified)',
      count: validCards.length,
      sampleMasked: `****-${clean.slice(-4)}`,
    });
  }

  // Avoid double-counting valid card numbers or SSNs as phone numbers
  const strippedForPhone = combined
    .replace(SSN_RE, ' ')
    .replace(CARD_CANDIDATE_RE, (m) => (luhnCheck(m.replace(/[\s-]/g, '')) ? ' ' : m));
  const phones = strippedForPhone.match(PHONE_RE) ?? [];
  const firstPhone = phones[0];
  if (firstPhone) {
    signals.push({
      type: 'PHONE',
      label: 'Phone number',
      count: phones.length,
      sampleMasked: maskSample(firstPhone),
    });
  }

  const secretKeys = combined.match(SECRET_KEY_RE) ?? [];
  const firstSecretKey = secretKeys[0];
  if (firstSecretKey) {
    signals.push({
      type: 'SECRET_KEY',
      label: 'API key / access token',
      count: secretKeys.length,
      sampleMasked: maskSample(firstSecretKey),
    });
  }

  const privateKeyBlocks = combined.match(PRIVATE_KEY_BLOCK_RE) ?? [];
  if (privateKeyBlocks.length > 0) {
    signals.push({
      type: 'PRIVATE_KEY_BLOCK',
      label: 'PEM private key header',
      count: privateKeyBlocks.length,
      sampleMasked: '-----BEGIN PRIVATE KEY-----',
    });
  }

  const hasRedactedPlaceholders = REDACTED_PLACEHOLDER_RE.test(combined);
  const hasUnredactedEntities = signals.length > 0 || Boolean(params.markConfidential);
  const keywords = combined.match(SENSITIVE_KEYWORD_RE) ?? [];
  const firstKeyword = keywords[0];
  const scrubbedTemplateKeywordsOnly =
    Boolean(firstKeyword) && hasRedactedPlaceholders && !hasUnredactedEntities;
  if (firstKeyword && !scrubbedTemplateKeywordsOnly) {
    signals.push({
      type: 'SENSITIVE_KEYWORD',
      label: 'Confidential/regulated keyword',
      count: keywords.length,
      sampleMasked: firstKeyword.toLowerCase(),
    });
  }

  if (params.markConfidential) {
    signals.push({
      type: 'USER_CONFIDENTIAL_TAG',
      label: 'User-marked confidential note',
      count: 1,
      sampleMasked: 'confidential=true',
    });
  }

  const hasRestricted =
    Boolean(params.markConfidential) ||
    signals.some(
      (s) => s.type === 'SSN' || s.type === 'CREDIT_CARD' || s.type === 'SECRET_KEY' || s.type === 'PRIVATE_KEY_BLOCK'
    );
  const hasSensitiveData = signals.length > 0;

  let classification: SensitivityReport['classification'] = 'STANDARD';
  if (hasRestricted) {
    classification = 'RESTRICTED_LOCAL';
  } else if (hasSensitiveData) {
    classification = 'SENSITIVE_PII';
  } else if (exceedsLocalContextBudget || requiresMultimodal) {
    classification = 'LONG_CONTEXT_CLOUD';
  }

  const reasons: string[] = [];
  if (hasSensitiveData) {
    reasons.push(
      `Detected ${signals.length} sensitive signal category(ies): ${signals.map((s) => `${s.label} (${s.count})`).join(', ')}.`
    );
  }
  if (requiresMultimodal) {
    reasons.push('Multimodal attachment present — cloud Gemini model offers fuller vision/document capacity.');
  }
  if (exceedsLocalContextBudget) {
    reasons.push(
      `Estimated ${estimatedTokens} tokens exceeds on-device local budget (${maxLocalTokens} tokens).`
    );
  }
  if (reasons.length === 0) {
    reasons.push(
      `Standard text prompt (~${estimatedTokens} tokens) within on-device Gemini Nano budget (${maxLocalTokens} tokens).`
    );
  }

  const recommendedTarget =
    hasSensitiveData || (!requiresMultimodal && !exceedsLocalContextBudget)
      ? 'on-device-nano'
      : 'firebase-ai-cloud';

  return {
    classification,
    hasSensitiveData,
    signals,
    estimatedTokens,
    charCount,
    requiresMultimodal,
    exceedsLocalContextBudget,
    recommendedTarget,
    reasons,
  };
}

export function redactSensitiveText(input: string): {
  redactedText: string;
  replacementsCount: number;
} {
  let count = 0;
  let emailIdx = 0;
  let ssnIdx = 0;
  let cardIdx = 0;
  let phoneIdx = 0;
  let keyIdx = 0;
  let patientIdIdx = 0;

  let out = input.replace(PRIVATE_KEY_BLOCK_RE, () => {
    count += 1;
    return '[REDACTED_PRIVATE_KEY_HEADER]';
  });

  out = out.replace(PATIENT_ID_RE, (_match, prefix: string) => {
    count += 1;
    patientIdIdx += 1;
    return `${prefix}[PATIENT_ID_${patientIdIdx}]`;
  });

  out = out.replace(SECRET_KEY_RE, () => {
    count += 1;
    keyIdx += 1;
    return `[SECRET_KEY_${keyIdx}]`;
  });

  out = out.replace(EMAIL_RE, () => {
    count += 1;
    emailIdx += 1;
    return `[EMAIL_${emailIdx}]`;
  });

  out = out.replace(SSN_RE, () => {
    count += 1;
    ssnIdx += 1;
    return `[SSN_${ssnIdx}]`;
  });

  out = out.replace(CARD_CANDIDATE_RE, (match) => {
    if (luhnCheck(match.replace(/[\s-]/g, ''))) {
      count += 1;
      cardIdx += 1;
      return `[CARD_${cardIdx}]`;
    }
    return match;
  });

  out = out.replace(PHONE_RE, () => {
    count += 1;
    phoneIdx += 1;
    return `[PHONE_${phoneIdx}]`;
  });

  return { redactedText: out, replacementsCount: count };
}
