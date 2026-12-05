import { io } from 'socket.io-client';

let socket = null;

/** One shared Socket.IO connection for the whole app. */
export function getSocket() {
  if (!socket) {
    socket = io(import.meta.env.VITE_API_URL || undefined, {
      transports: ['websocket', 'polling'],
      reconnectionDelayMax: 5000,
    });
  }
  return socket;
}
