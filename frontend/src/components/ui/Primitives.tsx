import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'blue' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...props
}) => {
  const variantClasses = {
    primary: 'bg-[#FF4D00] text-[#111111] hover:bg-[#E64500]',
    secondary: 'bg-[#F2F3F5] text-[#111111] hover:bg-[#FFFFFF]',
    blue: 'bg-[#0047AB] text-[#FFFFFF] hover:bg-[#003A8C]',
    ghost: 'bg-transparent text-[#111111] border-transparent hover:border-[#111111] hover:bg-[#F2F3F5]',
    danger: 'bg-[#111111] text-[#FFFFFF] hover:bg-[#FF4D00] hover:text-[#111111]',
  }[variant];

  const sizeClasses = size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3.5 py-2 text-xs';

  return (
    <button
      className={`btn-industrial inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${variantClasses} ${sizeClasses} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};

export const Panel: React.FC<{
  children: React.ReactNode;
  className?: string;
  title?: string;
  rightSlot?: React.ReactNode;
}> = ({ children, className = '', title, rightSlot }) => (
  <section className={`bg-[#F2F3F5] border border-[#111111] ${className}`}>
    {(title || rightSlot) && (
      <div className="px-4 py-2.5 border-b border-[#111111] flex items-center justify-between gap-2 bg-[#FFFFFF]">
        {title && <h2 className="micro-label text-[#111111]">{title}</h2>}
        {rightSlot}
      </div>
    )}
    {children}
  </section>
);

export const MetricCell: React.FC<{
  label: string;
  value: string | number;
  subtext?: string;
  accent?: 'none' | 'orange' | 'blue' | 'ok' | 'warn';
}> = ({ label, value, subtext, accent = 'none' }) => {
  const valueColor = {
    none: 'text-[#111111]',
    orange: 'text-[#FF4D00]',
    blue: 'text-[#0047AB]',
    ok: 'text-[#287A4B]',
    warn: 'text-[#D99000]',
  }[accent];

  return (
    <div className="bg-[#F2F3F5] p-4 flex flex-col justify-between">
      <span className="micro-label">{label}</span>
      <div className={`font-mono text-2xl font-semibold tabular-nums mt-2 ${valueColor}`}>
        {value}
      </div>
      {subtext && <span className="text-[11px] text-[#6B6B6B] mt-1 font-mono">{subtext}</span>}
    </div>
  );
};

export const Badge: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <span
    className={`inline-flex items-center px-1.5 py-0.5 border text-[10px] font-mono uppercase tracking-[0.06em] ${className}`}
  >
    {children}
  </span>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="bg-[#F2F3F5] border border-[#111111] p-8 text-center flex flex-col items-center justify-center gap-3">
    <div className="w-8 h-8 border border-[#111111] bg-[#E4E5E7] flex items-center justify-center font-mono text-xs font-bold">
      00
    </div>
    <div className="text-sm font-semibold uppercase tracking-[0.06em]">{title}</div>
    <p className="text-xs text-[#6B6B6B] max-w-md">{description}</p>
    {action && <div className="mt-1">{action}</div>}
  </div>
);

export const ErrorBanner: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => (
  <div className="bg-[#F2F3F5] border-2 border-[#FF4D00] p-4 flex items-center justify-between gap-4">
    <div className="flex items-center gap-3">
      <AlertTriangle className="w-5 h-5 text-[#FF4D00] shrink-0" />
      <div>
        <div className="micro-label text-[#FF4D00]">SYSTEM ERROR</div>
        <div className="text-xs text-[#111111] font-mono mt-0.5">{message}</div>
      </div>
    </div>
    {onRetry && (
      <Button variant="secondary" size="sm" onClick={onRetry}>
        Retry
      </Button>
    )}
  </div>
);

export const LoadingGrid: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="space-y-2">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="h-12 bg-[#F2F3F5] border border-[#D1D3D6] animate-pulse flex items-center px-4"
      >
        <div className="h-2.5 w-1/3 bg-[#D1D3D6]" />
      </div>
    ))}
  </div>
);

export const Drawer: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, children }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#111111]/40">
      <div className="w-full max-w-2xl bg-[#F2F3F5] border-l-2 border-[#111111] h-full flex flex-col">
        <div className="px-5 py-3.5 bg-[#FFFFFF] border-b border-[#111111] flex items-center justify-between">
          <div>
            <div className="text-sm font-bold uppercase tracking-[0.04em]">{title}</div>
            {subtitle && <div className="text-xs font-mono text-[#6B6B6B] mt-0.5">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail panel"
            className="p-1.5 border border-[#111111] bg-[#F2F3F5] hover:bg-[#FF4D00]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, description, confirmLabel = 'Confirm', onConfirm, onCancel }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/45 p-4">
      <div className="w-full max-w-md bg-[#F2F3F5] border-2 border-[#111111] shadow-hard">
        <div className="px-4 py-3 bg-[#FFFFFF] border-b border-[#111111]">
          <div className="text-xs font-bold uppercase tracking-[0.06em]">{title}</div>
        </div>
        <div className="p-4 text-xs text-[#111111] leading-relaxed">{description}</div>
        <div className="px-4 py-3 border-t border-[#111111] bg-[#E4E5E7] flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};

export const PageHeader: React.FC<{
  code: string;
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}> = ({ code, title, subtitle, actions }) => (
  <div className="pb-4 mb-5 border-b-2 border-[#111111] flex flex-col md:flex-row md:items-end justify-between gap-3">
    <div>
      <div className="micro-label font-mono">{code}</div>
      <h1 className="text-2xl font-bold tracking-tight text-[#111111] mt-0.5">{title}</h1>
      <p className="text-xs text-[#6B6B6B] mt-1">{subtitle}</p>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);
