import React, { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Cpu,
  Database,
  FlaskConical,
  Info,
  LayoutGrid,
  Menu,
  SearchCode,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import { apiClient } from '@/api/client';
import { HealthResponse } from '@/types/api';
import { useEventStream } from '@/hooks/useEventStream';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Overview', code: '01', icon: LayoutGrid },
  { to: '/traffic', label: 'Traffic Monitor', code: '02', icon: Activity },
  { to: '/analyzer', label: 'Threat Analyzer', code: '03', icon: SearchCode },
  { to: '/alerts', label: 'Alerts & Incidents', code: '04', icon: AlertTriangle },
  { to: '/models', label: 'ML Models', code: '05', icon: Cpu },
  { to: '/experiments', label: 'Experiments', code: '06', icon: FlaskConical },
  { to: '/datasets', label: 'Datasets', code: '07', icon: Database },
  { to: '/monitoring', label: 'Monitoring', code: '08', icon: BarChart3 },
  { to: '/settings', label: 'Settings', code: '09', icon: Settings },
  { to: '/about', label: 'About', code: '10', icon: Info },
];

export const AppLayout: React.FC = () => {
  useEventStream(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString('en-US', { hour12: false }));

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(new Date().toLocaleTimeString('en-US', { hour12: false }));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const { data: health } = useQuery<HealthResponse>({
    queryKey: ['health'],
    queryFn: async () => (await apiClient.get('/api/health')).data,
    refetchInterval: 8000,
  });

  const { data: alertStats } = useQuery<{ open: number; high_critical_open: number }>({
    queryKey: ['alerts', 'stats'],
    queryFn: async () => (await apiClient.get('/api/alerts/stats')).data,
    refetchInterval: 8000,
  });

  const simActive = health?.simulation_status === 'active';
  const systemHealthy = health?.status === 'ok';

  return (
    <div className="min-h-screen flex flex-col bg-[#E4E5E7] text-[#111111]">
      {/* Compact Structural Top Header */}
      <header className="h-12 bg-[#F2F3F5] border-b border-[#111111] px-4 flex items-center justify-between shrink-0 sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="lg:hidden p-1 border border-[#111111] bg-[#FFFFFF]"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-[#111111] text-[#FF4D00] flex items-center justify-center">
              <Shield className="w-4 h-4" />
            </div>
            <span className="font-bold tracking-tight text-sm uppercase">APIShield</span>
            <span className="hidden sm:inline-block text-[10px] font-mono px-1.5 py-0.5 border border-[#111111] bg-[#FFFFFF]">
              v{health?.version || '1.0.0'}
            </span>
          </div>
          <span className="hidden md:inline-block text-[10px] font-mono uppercase tracking-[0.08em] px-2 py-0.5 border border-[#0047AB] text-[#0047AB] bg-[#FFFFFF]">
            LOCAL DEMO ENV
          </span>
          {health?.synthetic_trained && (
            <span className="hidden xl:inline-block text-[10px] font-mono px-2 py-0.5 border border-[#6B6B6B] text-[#6B6B6B] bg-[#E4E5E7]">
              SYNTHETIC-TRAINED DEMO MODELS
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono">
          <div className="flex items-center gap-1.5 px-2 py-0.5 border border-[#111111] bg-[#FFFFFF]">
            <span
              className={`w-2 h-2 inline-block ${
                systemHealthy ? 'bg-[#287A4B]' : 'bg-[#FF4D00]'
              }`}
            />
            <span>SYS: {systemHealthy ? 'NOMINAL' : 'DEGRADED'}</span>
          </div>

          <div
            className={`hidden sm:flex items-center gap-1.5 px-2 py-0.5 border border-[#111111] ${
              simActive ? 'bg-[#FF4D00] text-[#111111] font-semibold' : 'bg-[#FFFFFF] text-[#6B6B6B]'
            }`}
          >
            <span>SIM: {simActive ? 'ACTIVE' : 'IDLE'}</span>
          </div>

          <NavLink
            to="/alerts"
            className="flex items-center gap-1.5 px-2 py-0.5 border border-[#111111] bg-[#FFFFFF] hover:bg-[#FF4D00] transition-colors"
          >
            <AlertTriangle className="w-3 h-3" />
            <span>ALERTS: {alertStats?.open ?? 0}</span>
          </NavLink>

          <span className="hidden md:inline text-[#6B6B6B] tabular-nums">{clock}</span>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Persistent Sidebar */}
        <aside
          className={`${
            mobileOpen ? 'block fixed inset-y-12 left-0 z-40' : 'hidden'
          } lg:block w-56 bg-[#F2F3F5] border-r border-[#111111] shrink-0 flex flex-col justify-between`}
        >
          <nav aria-label="Primary navigation" className="p-2 space-y-1">
            <div className="px-2 py-1.5 micro-label border-b border-[#D1D3D6] mb-2">
              INSTRUMENTATION
            </div>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center justify-between px-2.5 py-2 text-xs font-medium border transition-colors ${
                      isActive
                        ? 'bg-[#111111] text-[#FFFFFF] border-[#111111] border-l-4 border-l-[#FF4D00]'
                        : 'bg-transparent text-[#111111] border-transparent hover:bg-[#FFFFFF] hover:border-[#111111]'
                    }`
                  }
                >
                  <span className="flex items-center gap-2">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  <span className="font-mono text-[10px] opacity-70">{item.code}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="p-3 border-t border-[#111111] bg-[#E4E5E7] text-[10px] font-mono text-[#6B6B6B] space-y-1">
            <div className="text-[#111111] font-semibold uppercase">DEFENSIVE MODE</div>
            <div>Model: {health?.active_model_version || 'loading...'}</div>
            <div>No external payload execution</div>
          </div>
        </aside>

        {/* Main 12-column Swiss Grid Content */}
        <main className="flex-1 min-w-0 p-4 md:p-6 overflow-x-hidden">
          <div className="max-w-[1440px] mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};
