import { useEffect, useRef, useState } from 'react';
import { getSocket } from './socket.js';

/**
 * Keeps a page in sync with the queue without a page refresh.
 * - Subscribes to the office room; every "queue:update" triggers a (debounced) refetch.
 * - Falls back to slow polling so the page still recovers if the socket drops.
 * Returns `connected` for the "Live" indicator.
 */
export function useLive(officeId, refetch, { pollMs = 30000, onRecall } = {}) {
  const [connected, setConnected] = useState(false);
  const refetchRef = useRef(refetch);
  const recallRef = useRef(onRecall);
  refetchRef.current = refetch;
  recallRef.current = onRecall;

  useEffect(() => {
    const socket = getSocket();
    let timer;
    const trigger = () => {
      clearTimeout(timer);
      timer = setTimeout(() => refetchRef.current?.(), 200);
    };
    const subscribe = () => {
      if (officeId) socket.emit('subscribe', { officeId });
      setConnected(true);
      trigger(); // catch up on anything missed while disconnected
    };
    const onUpdate = (p) => {
      if (!officeId || p.officeId === officeId) trigger();
    };
    const onDisconnect = () => setConnected(false);
    const onRecallEvent = (p) => {
      if (!officeId || p.officeId === officeId) recallRef.current?.(p);
    };

    socket.on('connect', subscribe);
    socket.on('disconnect', onDisconnect);
    socket.on('queue:update', onUpdate);
    socket.on('token:recall', onRecallEvent);
    if (socket.connected) {
      if (officeId) socket.emit('subscribe', { officeId });
      setConnected(true);
    }
    const poll = setInterval(() => refetchRef.current?.(), pollMs);
    // Background tabs throttle timers and can miss socket events, so catch up as soon as the tab is visible again.
    const onVisible = () => {
      if (document.visibilityState === 'visible') trigger();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', trigger);
    return () => {
      socket.off('connect', subscribe);
      socket.off('disconnect', onDisconnect);
      socket.off('queue:update', onUpdate);
      socket.off('token:recall', onRecallEvent);
      if (officeId) socket.emit('unsubscribe', { officeId });
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', trigger);
      clearTimeout(timer);
    };
  }, [officeId, pollMs]);

  return connected;
}
