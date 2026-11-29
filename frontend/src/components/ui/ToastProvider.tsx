import React, { createContext, useCallback, useContext, useState } from 'react';
import { X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: 'info' | 'success' | 'warning' | 'error';
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue>({
  pushToast: () => {},
});

export const useToast = () => useContext(ToastContext);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const borderMarker = (variant: ToastMessage['variant']) => {
    switch (variant) {
      case 'error':
        return 'border-l-4 border-l-[#FF4D00]';
      case 'warning':
        return 'border-l-4 border-l-[#D99000]';
      case 'success':
        return 'border-l-4 border-l-[#287A4B]';
      default:
        return 'border-l-4 border-l-[#0047AB]';
    }
  };

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto bg-[#F2F3F5] border border-[#111111] shadow-hard p-3 flex items-start justify-between gap-2 ${borderMarker(t.variant)}`}
          >
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.06em] text-[#111111]">
                {t.title}
              </div>
              {t.description && (
                <div className="text-xs text-[#6B6B6B] mt-1 font-mono">{t.description}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="p-0.5 text-[#111111] hover:bg-[#E4E5E7] border border-transparent hover:border-[#111111]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
