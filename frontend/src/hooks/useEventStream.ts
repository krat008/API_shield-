import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';

export function useEventStream(enabled = true) {
  const queryClient = useQueryClient();
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let ws: WebSocket | null = null;
    let closedByCleanup = false;

    const connect = () => {
      const configured = import.meta.env.VITE_WS_BASE_URL;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const baseUrl = configured || `${protocol}//${window.location.host}`;
      try {
        ws = new WebSocket(`${baseUrl}/ws/events`);
      } catch {
        return;
      }

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'request_event') {
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            queryClient.invalidateQueries({ queryKey: ['requests'] });
            queryClient.invalidateQueries({ queryKey: ['monitoring'] });
          } else if (msg.type === 'alert_created') {
            queryClient.invalidateQueries({ queryKey: ['alerts'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          } else if (msg.type === 'simulation_status') {
            queryClient.invalidateQueries({ queryKey: ['simulation'] });
            queryClient.invalidateQueries({ queryKey: ['health'] });
          } else if (msg.type === 'model_status') {
            queryClient.invalidateQueries({ queryKey: ['models'] });
            queryClient.invalidateQueries({ queryKey: ['experiments'] });
            queryClient.invalidateQueries({ queryKey: ['health'] });
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        if (!closedByCleanup) {
          timerRef.current = window.setTimeout(connect, 4000);
        }
      };
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (ws) ws.close();
    };
  }, [enabled, queryClient]);
}
