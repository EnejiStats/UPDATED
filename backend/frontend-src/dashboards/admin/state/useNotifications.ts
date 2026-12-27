/** Admin notifications, reloaded when the server pushes one over /ws/member/admin, and every minute. */
import { useCallback, useEffect, useState } from 'preact/hooks';
import { isAbortError, notificationsApi } from '../api';
import type { Dict } from '../types';

const CHANGED = 'eneji:admin-notifications';

export function useNotifications(enabled: boolean) {
  const [state, setState] = useState<{ items: Dict[]; unread: number; loaded: boolean; error: string }>({ items: [], unread: 0, loaded: false, error: '' });
  const [nonce, setNonce] = useState(0);
  const refresh = useCallback(() => window.dispatchEvent(new CustomEvent(CHANGED)), []);

  useEffect(() => {
    const onChange = () => setNonce((n) => n + 1);
    window.addEventListener(CHANGED, onChange);
    const timer = window.setInterval(() => { if (!document.hidden) onChange(); }, 60000);
    return () => { window.removeEventListener(CHANGED, onChange); window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    notificationsApi.list(controller.signal)
      .then((data) => setState({ items: data.notifications || [], unread: Number(data.unread) || 0, loaded: true, error: '' }))
      .catch((error) => { if (!isAbortError(error)) setState((s) => ({ ...s, error: 'Notifications could not be refreshed.' })); });
    return () => controller.abort();
  }, [enabled, nonce]);

  return { ...state, refresh };
}

/** One socket for the whole dashboard; it only says "something new arrived". */
export function useAdminSocket(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return undefined;
    let socket: WebSocket | null = null;
    let retry = 0;
    let closed = false;
    const connect = () => {
      const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
      socket = new WebSocket(`${scheme}://${window.location.host}/ws/member/admin`);
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data));
          if (message.type === 'ping') socket?.send('ping');
          if (message.type === 'notification' || (message.type === 'sync' && message.topics?.includes('notification'))) window.dispatchEvent(new CustomEvent(CHANGED));
        } catch { /* not a JSON frame */ }
      };
      socket.onclose = () => { if (!closed) retry = window.setTimeout(connect, 15000); };
    };
    connect();
    return () => { closed = true; window.clearTimeout(retry); socket?.close(); };
  }, [enabled]);
}
