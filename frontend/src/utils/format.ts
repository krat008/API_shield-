export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatPct(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return 'N/A';
  return `${(val * 100).toFixed(1)}%`;
}

export function formatMetric(val: number | null | undefined, digits = 3): string {
  if (val === null || val === undefined || Number.isNaN(val)) return 'N/A';
  return val.toFixed(digits);
}

export function severityBadgeClass(severity: string): string {
  switch (severity.toUpperCase()) {
    case 'CRITICAL':
      return 'bg-[#FF4D00] text-[#111111] border-[#111111] font-semibold';
    case 'HIGH':
      return 'bg-[#FF4D00]/20 text-[#111111] border-[#FF4D00] font-semibold';
    case 'MEDIUM':
      return 'bg-[#D99000]/20 text-[#111111] border-[#D99000] font-semibold';
    default:
      return 'bg-[#287A4B]/15 text-[#287A4B] border-[#287A4B] font-medium';
  }
}

export function statusBadgeClass(status: string): string {
  switch (status.toUpperCase()) {
    case 'OPEN':
    case 'FAILED':
      return 'bg-[#FF4D00] text-[#111111] border-[#111111]';
    case 'INVESTIGATING':
    case 'TRAINING':
    case 'MODERATE_SHIFT':
      return 'bg-[#D99000]/20 text-[#111111] border-[#D99000]';
    case 'ACTIVE':
    case 'COMPLETED':
    case 'READY':
    case 'STABLE':
    case 'RESOLVED':
      return 'bg-[#287A4B]/15 text-[#287A4B] border-[#287A4B]';
    case 'FALSE_POSITIVE':
    case 'ARCHIVED':
      return 'bg-[#D1D3D6] text-[#111111] border-[#6B6B6B]';
    default:
      return 'bg-[#F2F3F5] text-[#111111] border-[#111111]';
  }
}
