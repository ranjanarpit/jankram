import { Server } from 'socket.io';
import { isObjectId } from '../utils/errors.js';

let io = null;

export function initRealtime(httpServer, origins) {
  io = new Server(httpServer, {
    cors: { origin: origins, methods: ['GET', 'POST'] },
  });

  io.on('connection', (socket) => {
    // Clients subscribe to an office room. Events carry no personal data: they only
    // tell the client "something changed, refetch", and the REST endpoints enforce access.
    socket.on('subscribe', ({ officeId } = {}) => {
      if (isObjectId(officeId)) socket.join(`office:${officeId}`);
    });
    socket.on('unsubscribe', ({ officeId } = {}) => {
      if (isObjectId(officeId)) socket.leave(`office:${officeId}`);
    });
  });
  return io;
}

export function emitQueueUpdate(officeId) {
  if (!io) return;
  io.to(`office:${officeId}`).emit('queue:update', { officeId: String(officeId), at: Date.now() });
}

export function emitRecall(officeId, payload) {
  if (!io) return;
  io.to(`office:${officeId}`).emit('token:recall', { officeId: String(officeId), ...payload });
}

export function closeRealtime() {
  if (io) io.close();
}
