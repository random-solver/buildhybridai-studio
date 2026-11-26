import { describe, expect, it } from 'vitest';
import {
  classifyPromptSensitivity,
  estimateTokens,
  luhnCheck,
  redactSensitiveText,
} from '../src/services/privacyClassifier';

describe('privacyClassifier', () => {
  it('detects email, SSN, phone, and HIPAA keywords as RESTRICTED_LOCAL', () => {
    const report = classifyPromptSensitivity({
      prompt:
        'Patient diagnosis: insomnia. Contact alice@example.com or (415) 555-0142. SSN: 123-45-6789.',
    });

    expect(report.classification).toBe('RESTRICTED_LOCAL');
    expect(report.hasSensitiveData).toBe(true);
    expect(report.recommendedTarget).toBe('on-device-nano');
    expect(report.signals.map((s) => s.type)).toEqual(
      expect.arrayContaining(['EMAIL', 'SSN', 'PHONE', 'SENSITIVE_KEYWORD'])
    );
  });

  it('validates payment cards via Luhn check without flagging arbitrary 16-digit IDs', () => {
    // 4111111111111111 passes Luhn; 4111111111111112 fails Luhn
    expect(luhnCheck('4111111111111111')).toBe(true);
    expect(luhnCheck('4111111111111112')).toBe(false);

    const safeReport = classifyPromptSensitivity({
      prompt: 'Tracking reference number 4111111111111112 for warehouse shipment.',
    });
    expect(safeReport.signals.some((s) => s.type === 'CREDIT_CARD')).toBe(false);

    const cardReport = classifyPromptSensitivity({
      prompt: 'Charge card 4111-1111-1111-1111 immediately.',
    });
    expect(cardReport.classification).toBe('RESTRICTED_LOCAL');
    expect(cardReport.signals.some((s) => s.type === 'CREDIT_CARD')).toBe(true);
  });

  it('detects API keys and PEM private key headers', () => {
    const report = classifyPromptSensitivity({
      prompt:
        'GITHUB=ghp_1234567890abcdefghij123456\n-----BEGIN PRIVATE KEY-----\nMIIEvA...',
    });
    expect(report.classification).toBe('RESTRICTED_LOCAL');
    expect(report.signals.map((s) => s.type)).toEqual(
      expect.arrayContaining(['SECRET_KEY', 'PRIVATE_KEY_BLOCK'])
    );
  });

  it('classifies long context or multimodal inputs as LONG_CONTEXT_CLOUD when no PII is present', () => {
    const longPrompt = 'Architecture review section. '.repeat(500);
    const report = classifyPromptSensitivity({
      prompt: longPrompt,
      maxLocalTokens: 500,
    });
    expect(report.exceedsLocalContextBudget).toBe(true);
    expect(report.classification).toBe('LONG_CONTEXT_CLOUD');
    expect(report.recommendedTarget).toBe('firebase-ai-cloud');

    const multimodalReport = classifyPromptSensitivity({
      prompt: 'Describe this architectural diagram.',
      hasMultimodalInput: true,
    });
    expect(multimodalReport.classification).toBe('LONG_CONTEXT_CLOUD');
  });

  it('redacts emails, phones, SSNs, cards, and secrets cleanly', () => {
    const raw =
      'Email bob@test.io, SSN 123-45-6789, phone 415-555-0100, key AIzaSyAbcdefghijklmnopqrstuvwxyz12345.';
    const { redactedText, replacementsCount } = redactSensitiveText(raw);
    expect(replacementsCount).toBe(4);
    expect(redactedText).not.toContain('bob@test.io');
    expect(redactedText).not.toContain('123-45-6789');
    expect(redactedText).not.toContain('415-555-0100');
    expect(redactedText).not.toContain('AIzaSy');

    const postRedact = classifyPromptSensitivity({ prompt: redactedText });
    expect(postRedact.hasSensitiveData).toBe(false);
  });

  it('redacts clinical Patient IDs idempotently and still blocks if unredacted secrets remain', () => {
    const clinical = 'Patient ID: P-99421, email jane@example.org, SSN 123-45-6789.';
    const firstPass = redactSensitiveText(clinical);
    expect(firstPass.redactedText).toContain('Patient ID: [PATIENT_ID_1]');
    expect(firstPass.redactedText).not.toContain('P-99421');
    expect(firstPass.replacementsCount).toBe(3);

    const secondPass = redactSensitiveText(firstPass.redactedText);
    expect(secondPass.replacementsCount).toBe(0);
    expect(secondPass.redactedText).toBe(firstPass.redactedText);

    const stillLeaky = classifyPromptSensitivity({
      prompt: `${firstPass.redactedText} Leaked token: ghp_1234567890abcdefghijklmnop`,
    });
    expect(stillLeaky.hasSensitiveData).toBe(true);
    expect(stillLeaky.classification).toBe('RESTRICTED_LOCAL');
  });

  it('estimates token counts safely for empty and non-empty strings', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('hello world')).toBeGreaterThan(0);
  });
});
