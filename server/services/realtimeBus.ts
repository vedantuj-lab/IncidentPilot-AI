import crypto from 'crypto';
import { EventEmitter } from 'events';
import type { Response } from 'express';
import type { RealtimeEvent } from '../../src/types/incidentpilot.ts';
import type { AuthenticatedRequest } from '../security/auth.ts';
import { store } from '../store/persistence.ts';

class RealtimeEventBus extends EventEmitter {}

const bus = new RealtimeEventBus();
bus.setMaxListeners(200);

export function broadcastRealtimeEvent(
  event: Omit<RealtimeEvent, 'eventId' | 'timestamp'>
): RealtimeEvent {
  const fullEvent: RealtimeEvent = {
    ...event,
    eventId: `evt-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
  };
  bus.emit('workspace_event', fullEvent);
  return fullEvent;
}

export function sseStreamHandler(req: AuthenticatedRequest, res: Response) {
  const user = req.user;
  if (!user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const initialPayload = JSON.stringify({
    eventId: `evt-init-${crypto.randomUUID().slice(0, 6)}`,
    type: 'stream.connected',
    actorId: user.userId,
    actorName: user.name,
    summary: `Connected to live workspace event stream (${user.role})`,
    timestamp: new Date().toISOString(),
  });
  res.write(`data: ${initialPayload}\n\n`);

  const onEvent = (evt: RealtimeEvent) => {
    if (evt.projectId && !store.canUserAccessProject(user, evt.projectId)) {
      return;
    }
    try {
      res.write(`data: ${JSON.stringify(evt)}\n\n`);
    } catch {
      // Ignore write errors on closed sockets
    }
  };

  bus.on('workspace_event', onEvent);

  const keepAlive = setInterval(() => {
    try {
      res.write(`: keepalive ${Date.now()}\n\n`);
    } catch {
      // Ignore closed stream errors
    }
  }, 25_000);

  req.on('close', () => {
    clearInterval(keepAlive);
    bus.off('workspace_event', onEvent);
  });
}
