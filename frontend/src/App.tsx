import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { AppLayout } from '@/layouts/AppLayout';
import { DashboardPage } from '@/pages/Dashboard/DashboardPage';
import { TrafficPage } from '@/pages/Traffic/TrafficPage';
import { AnalyzerPage } from '@/pages/Analyzer/AnalyzerPage';
import { AlertsPage } from '@/pages/Alerts/AlertsPage';
import { ModelsPage } from '@/pages/Models/ModelsPage';
import { ExperimentsPage } from '@/pages/Experiments/ExperimentsPage';
import { DatasetsPage } from '@/pages/Datasets/DatasetsPage';
import { MonitoringPage } from '@/pages/Monitoring/MonitoringPage';
import { SettingsPage } from '@/pages/Settings/SettingsPage';
import { AboutPage } from '@/pages/About/AboutPage';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 2000,
      refetchOnWindowFocus: false,
    },
  },
});

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<AppLayout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="traffic" element={<TrafficPage />} />
        <Route path="analyzer" element={<AnalyzerPage />} />
        <Route path="alerts" element={<AlertsPage />} />
        <Route path="models" element={<ModelsPage />} />
        <Route path="experiments" element={<ExperimentsPage />} />
        <Route path="datasets" element={<DatasetsPage />} />
        <Route path="monitoring" element={<MonitoringPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="about" element={<AboutPage />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}
