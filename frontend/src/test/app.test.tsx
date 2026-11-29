import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '@/App';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { apiClient } from '@/api/client';

vi.mock('@/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/api/client')>('@/api/client');
  return {
    ...actual,
    apiClient: {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    },
  };
});

const mockedApi = apiClient as unknown as {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
};

function renderAtRoute(route: string) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[route]}>
          <AppRoutes />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe('APIShield Frontend Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedApi.get.mockImplementation((url: string) => {
      if (url.startsWith('/api/health')) {
        return Promise.resolve({
          data: {
            status: 'ok',
            version: '1.0.0',
            environment: 'development',
            database_status: 'healthy',
            ml_model_status: 'ready',
            active_model_version: 'rf-v1.0.0+if-v1.0.0',
            classifier_type: 'random_forest',
            synthetic_trained: true,
            simulation_status: 'idle',
          },
        });
      }
      if (url.startsWith('/api/alerts/stats')) {
        return Promise.resolve({ data: { total: 1, open: 1, investigating: 0, resolved: 0, false_positive: 0, high_critical_open: 1 } });
      }
      if (url.startsWith('/api/dashboard/overview')) {
        return Promise.resolve({
          data: {
            window: '24h',
            metrics: {
              total_requests: 0,
              normal_requests: 0,
              threats_detected: 0,
              anomalous_requests: 0,
              open_alerts: 0,
              high_critical_alerts: 0,
              detection_engine_status: 'ONLINE',
              average_latency_ms: 0,
            },
            model_health: {
              classifier_loaded: true,
              classifier_version: 'rf-v1.0.0',
              classifier_type: 'random_forest',
              classifier_synthetic: true,
              anomaly_loaded: true,
              anomaly_version: 'if-v1.0.0',
            },
            simulation_status: { active: false, generated_count: 0 },
            recent_events: [],
            latest_alerts: [],
          },
        });
      }
      if (url.startsWith('/api/dashboard/')) {
        return Promise.resolve({ data: [] });
      }
      if (url.startsWith('/api/requests')) {
        return Promise.resolve({
          data: {
            items: [
              {
                id: 10,
                event_uuid: 'abc-123',
                timestamp: '2026-11-29T10:00:00Z',
                source_ip: '203.0.113.5',
                method: 'GET',
                endpoint: '/api/v1/products',
                status_code: 400,
                request_size: 120,
                classifier_label: 'SQL Injection',
                classifier_confidence: 0.91,
                attack_probability: 0.94,
                anomaly_score: 0.72,
                anomaly_detected: true,
                risk_score: 84.5,
                severity: 'CRITICAL',
                decision: 'CRITICAL',
                detection_reason: 'SQL Injection Pattern Indicator',
                analysis_latency_ms: 4.2,
                model_version: 'rf-v1.0.0+if-v1.0.0',
                simulation_flag: false,
              },
            ],
            total: 1,
            page: 1,
            page_size: 25,
            total_pages: 1,
          },
        });
      }
      if (url.startsWith('/api/alerts')) {
        return Promise.resolve({
          data: {
            items: [
              {
                id: 7,
                alert_uuid: 'al-7',
                request_event_id: 10,
                created_at: '2026-11-29T10:00:00Z',
                severity: 'CRITICAL',
                attack_category: 'SQL Injection',
                risk_score: 84.5,
                source_ip: '203.0.113.5',
                endpoint: '/api/v1/products',
                title: 'CRITICAL: SQL Injection on GET /api/v1/products',
                description: 'Detected SQLi pattern.',
                detection_reason: 'Classification=SQL Injection',
                status: 'OPEN',
                assigned_to: null,
                notes: '',
                resolved_at: null,
                updated_at: '2026-11-29T10:00:00Z',
                model_version: 'rf-v1.0.0+if-v1.0.0',
              },
            ],
            total: 1,
            page: 1,
            page_size: 25,
            total_pages: 1,
          },
        });
      }
      return Promise.resolve({ data: {} });
    });
  });

  it('renders dashboard empty state and triggers demo traffic simulation', async () => {
    mockedApi.post.mockResolvedValueOnce({ data: { generated_count: 15, simulation_flag: true, results: [] } });
    renderAtRoute('/dashboard');

    await waitFor(() => {
      expect(screen.getByText('No Analyzed API Requests Recorded')).toBeInTheDocument();
    });

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Generate Demo Traffic' }));

    await waitFor(() => {
      expect(mockedApi.post).toHaveBeenCalledWith(
        '/api/simulation/generate',
        expect.objectContaining({ count: 15 })
      );
    });
  });

  it('validates and submits request in Threat Analyzer and renders results', async () => {
    mockedApi.post.mockResolvedValueOnce({
      data: {
        request_id: 55,
        event_uuid: 'ev-55',
        timestamp: '2026-11-29T10:00:00Z',
        classification: 'SQL Injection',
        confidence: 0.93,
        attack_probability: 0.96,
        class_probabilities: { 'SQL Injection': 0.93, Normal: 0.04 },
        anomaly_score: 0.68,
        anomaly_detected: true,
        rule_hits: [
          {
            rule_id: 'r1',
            name: 'SQL Injection Pattern Indicator',
            category: 'SQL Injection',
            severity: 'HIGH',
            score_contribution: 45,
            reason: 'sql_indicator_count observed at 2',
          },
        ],
        risk_score: 86.2,
        severity: 'CRITICAL',
        decision: 'CRITICAL',
        explanation: 'Supervised classifier predicted SQL Injection.',
        recommended_action: 'Validate and parameterize database queries.',
        feature_values: { sql_indicator_count: 2 },
        analysis_latency_ms: 5.1,
        model_version: 'rf-v1.0.0+if-v1.0.0',
        alert_created: true,
        alert_id: 12,
        simulation_flag: false,
      },
    });

    renderAtRoute('/analyzer');
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Suspicious SQL-like Input' }));
    await user.click(screen.getByRole('button', { name: /Analyze Request/i }));

    await waitFor(() => {
      expect(screen.getByText('86.2')).toBeInTheDocument();
      expect(screen.getByText('SQL Injection Pattern Indicator')).toBeInTheDocument();
    });
  });

  it('renders Traffic Monitor table and filters', async () => {
    renderAtRoute('/traffic');
    await waitFor(() => {
      expect(screen.getByText('/api/v1/products')).toBeInTheDocument();
      expect(screen.getByText('203.0.113.5')).toBeInTheDocument();
    });
  });

  it('allows updating alert status from Alerts page', async () => {
    mockedApi.patch.mockResolvedValueOnce({
      data: {
        id: 7,
        alert_uuid: 'al-7',
        request_event_id: 10,
        created_at: '2026-11-29T10:00:00Z',
        severity: 'CRITICAL',
        attack_category: 'SQL Injection',
        risk_score: 84.5,
        source_ip: '203.0.113.5',
        endpoint: '/api/v1/products',
        title: 'CRITICAL: SQL Injection on GET /api/v1/products',
        description: 'Detected SQLi pattern.',
        detection_reason: 'Classification=SQL Injection',
        status: 'RESOLVED',
        assigned_to: '',
        notes: '',
        resolved_at: '2026-11-29T10:05:00Z',
        updated_at: '2026-11-29T10:05:00Z',
        model_version: 'rf-v1.0.0+if-v1.0.0',
      },
    });

    renderAtRoute('/alerts');
    await waitFor(() => {
      expect(screen.getByText('#7')).toBeInTheDocument();
    });

    const user = userEvent.setup();
    await user.click(screen.getByText('#7'));
    await user.click(screen.getByRole('button', { name: 'RESOLVED' }));

    await waitFor(() => {
      expect(mockedApi.patch).toHaveBeenCalledWith(
        '/api/alerts/7',
        expect.objectContaining({ status: 'RESOLVED' })
      );
    });
  });

  it('renders error banner when dashboard fails to load', async () => {
    mockedApi.get.mockImplementation((url: string) => {
      if (url.startsWith('/api/dashboard/overview')) {
        return Promise.reject(new Error('Backend unreachable'));
      }
      return Promise.resolve({ data: {} });
    });

    renderAtRoute('/dashboard');
    await waitFor(() => {
      expect(screen.getByText('SYSTEM ERROR')).toBeInTheDocument();
      expect(screen.getByText('Backend unreachable')).toBeInTheDocument();
    });
  });
});
