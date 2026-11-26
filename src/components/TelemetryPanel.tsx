import React from 'react';
import { BarChart3, Download, Shield, Trash2 } from 'lucide-react';
import type { InferenceRunResult } from '../types';
import { exportTelemetryJson, summarizeTelemetry } from '../services/telemetry';

interface TelemetryPanelProps {
  runs: InferenceRunResult[];
  onClearRuns: () => void;
}

export const TelemetryPanel: React.FC<TelemetryPanelProps> = ({ runs, onClearRuns }) => {
  const summary = summarizeTelemetry(runs);

  const handleDownloadJson = () => {
    const content = exportTelemetryJson(runs);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `buildhybridai-telemetry-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title">
          <BarChart3 size={18} color="#22d3ee" />
          Hybrid Latency, Token Cost & Privacy Telemetry Comparator
        </h2>
        <div className="controls-row" style={{ marginTop: 0 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleDownloadJson}
            disabled={runs.length === 0}
          >
            <Download size={14} /> Export JSON
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClearRuns}
            disabled={runs.length === 0}
          >
            <Trash2 size={14} /> Clear
          </button>
        </div>
      </div>

      <div className="metrics-grid">
        <div className="metric-tile">
          <div className="metric-label">Total Executions</div>
          <div className="metric-value">{summary.totalRuns}</div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">On-Device Nano Runs</div>
          <div className="metric-value" style={{ color: 'var(--emerald)' }}>
            {summary.onDeviceRuns}
          </div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">Firebase Cloud Runs</div>
          <div className="metric-value" style={{ color: 'var(--cyan)' }}>
            {summary.cloudRuns}
          </div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">PII Protected On-Device</div>
          <div className="metric-value" style={{ color: 'var(--amber)' }}>
            <Shield size={16} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            {summary.piiProtectedCount}
          </div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">Avg On-Device TTFT / Total</div>
          <div className="metric-value" style={{ fontSize: '1.02rem' }}>
            {summary.avgOnDeviceTtftMs}ms / {summary.avgOnDeviceLatencyMs}ms
          </div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">Avg Cloud TTFT / Total</div>
          <div className="metric-value" style={{ fontSize: '1.02rem' }}>
            {summary.avgCloudTtftMs}ms / {summary.avgCloudLatencyMs}ms
          </div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">Cloud Spend (Est.)</div>
          <div className="metric-value" style={{ fontSize: '1.02rem' }}>
            ${summary.totalCloudSpendUsd.toFixed(6)}
          </div>
        </div>
        <div className="metric-tile">
          <div className="metric-label">Saved via On-Device</div>
          <div className="metric-value" style={{ fontSize: '1.02rem', color: 'var(--emerald)' }}>
            ${summary.totalEstimatedSavingsUsd.toFixed(6)}
          </div>
        </div>
      </div>

      {runs.length === 0 ? (
        <div className="privacy-banner">
          No inference runs recorded yet. Execute a prompt in the <strong>Workbench</strong> tab to
          compare TTFT, throughput, privacy pinning, and cloud cost metrics.
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Prompt Preview</th>
                <th>Backend</th>
                <th>Sensitivity</th>
                <th>TTFT</th>
                <th>Total</th>
                <th>Tok/s</th>
                <th>Cost / Saved</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.timestamp).toLocaleTimeString()}</td>
                  <td>{r.promptPreview}</td>
                  <td>
                    <span
                      className={`pill ${
                        r.backendUsed === 'on-device-nano'
                          ? 'ok'
                          : r.backendUsed === 'firebase-ai-cloud'
                            ? 'info'
                            : r.backendUsed === 'blocked-by-policy'
                              ? 'danger'
                              : 'warn'
                      }`}
                    >
                      {r.backendUsed}
                    </span>
                  </td>
                  <td>{r.sensitivityClass}</td>
                  <td>{r.ttftMs}ms</td>
                  <td>{r.totalLatencyMs}ms</td>
                  <td>{r.tokensPerSec}</td>
                  <td>
                    {r.backendUsed === 'on-device-nano'
                      ? `Saved $${r.savedUsd.toFixed(5)}`
                      : `$${r.estimatedCloudCostUsd.toFixed(5)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
