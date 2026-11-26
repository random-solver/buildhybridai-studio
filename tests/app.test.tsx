import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App';

describe('BuildHybridAI Studio App', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders workbench, detects PII on initial preset, and redacts PII on click', async () => {
    render(<App />);

    expect(screen.getByText('BuildHybridAI Studio')).toBeInTheDocument();
    expect(screen.getByText(/Classifier: RESTRICTED_LOCAL/i)).toBeInTheDocument();

    const redactBtn = screen.getByRole('button', { name: /Redact PII for Cloud Safety/i });
    fireEvent.click(redactBtn);

    await waitFor(() => {
      expect(screen.getByText(/Classifier: STANDARD/i)).toBeInTheDocument();
    });
  });

  it('runs hybrid execution and records telemetry into the Comparator tab', async () => {
    render(<App />);

    // Select non-sensitive preset
    fireEvent.click(screen.getByText('Offline-Ready Product Brief'));
    fireEvent.click(screen.getByRole('button', { name: /Run Hybrid Inference/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/\[LOCAL DETERMINISTIC EVALUATOR — NO GEMINI NANO OR CLOUD API EXECUTED\]/i)
      ).toBeInTheDocument();
    });

    // Switch to Telemetry tab and verify run was recorded
    fireEvent.click(screen.getByRole('button', { name: /Telemetry & Comparator \(1\)/i }));
    expect(screen.getByText(/Hybrid Latency, Token Cost & Privacy Telemetry Comparator/i)).toBeInTheDocument();
    expect(screen.getByText('local-evaluator')).toBeInTheDocument();
  });

  it('switches to Setup and Architecture tabs cleanly', async () => {
    render(<App />);

    expect(await screen.findByText(/Nano: unavailable/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Firebase & Chrome Setup/i }));
    expect(screen.getByText(/Firebase AI Logic & App Check Configuration/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Architecture/i }));
    expect(
      screen.getByText(/Hybrid AI Logic Architecture & Runtime SDK Verification/i)
    ).toBeInTheDocument();
  });
});
