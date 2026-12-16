/**
 * A stand-in for Supabase Realtime, for end-to-end tests: the WebSocket at
 * `/realtime/v1/websocket` on the Supabase stand-in's own address (supabase-mock.ts), speaking
 * the Phoenix protocol (version 2.0.0, JSON arrays) that `@supabase/realtime-js` speaks. It
 * answers heartbeats, joins and leaves, and sends broadcasts. It knows only private broadcast
 * topics: whether a session may join one is the stand-in's call (`mayJoin`), as Realtime asks
 * the database's `realtime.messages` policies.
 */
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';

import { type WebSocket, WebSocketServer } from 'ws';

/** `[join_ref, ref, topic, event, payload]`. */
type Frame = [string | null, string | null, string, string, unknown];

export interface RealtimeMock {
  /** Sends `event` to every socket joined to `topic` (as `realtime.send` names it, no prefix). */
  broadcast: (topic: string, event: string, payload: unknown) => void;
  /** Closes every socket, as a dropped connection does; clients join again by themselves. */
  dropAll: () => void;
  /** How many sockets are joined to `topic` now. */
  joined: (topic: string) => number;
}

export interface RealtimeMockOptions {
  /** The publishable key the socket must carry (`?apikey=`). */
  key: string;
  /** Whether the session with this access token may join this private topic. */
  mayJoin: (topic: string, accessToken: string) => boolean;
}

const PREFIX = 'realtime:';

function parseFrame(data: unknown): Frame | null {
  try {
    const value: unknown = JSON.parse(String(data));
    if (!Array.isArray(value) || value.length !== 5) return null;
    const [joinRef, ref, topic, event, payload] = value as unknown[];
    if (typeof topic !== 'string' || typeof event !== 'string') return null;
    return [
      typeof joinRef === 'string' ? joinRef : null,
      typeof ref === 'string' ? ref : null,
      topic,
      event,
      payload,
    ];
  } catch {
    return null;
  }
}

function reply(socket: WebSocket, frame: Frame, status: 'ok' | 'error', response: unknown): void {
  const [joinRef, ref, topic] = frame;
  socket.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status, response }]));
}

/** Adds Realtime to the stand-in's HTTP server. */
export function attachRealtime(server: Server, options: RealtimeMockOptions): RealtimeMock {
  const sockets = new WebSocketServer({ noServer: true });
  /** Each socket's joined topics, with their join refs. */
  const members = new Map<WebSocket, Map<string, string | null>>();

  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (url.pathname !== '/realtime/v1/websocket') {
      socket.end('HTTP/1.1 404 Not Found\r\n\r\n');
      return;
    }
    if (url.searchParams.get('apikey') !== options.key) {
      socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => {
      sockets.emit('connection', ws, request);
    });
  });

  sockets.on('connection', (ws: WebSocket) => {
    const topics = new Map<string, string | null>();
    members.set(ws, topics);
    ws.on('close', () => {
      members.delete(ws);
    });
    ws.on('message', (data) => {
      const frame = parseFrame(data);
      if (frame === null) return;
      const [joinRef, , topic, event, payload] = frame;
      if (topic === 'phoenix' && event === 'heartbeat') {
        reply(ws, frame, 'ok', {});
        return;
      }
      switch (event) {
        case 'phx_join': {
          const body = (payload ?? {}) as {
            access_token?: unknown;
            config?: { private?: unknown };
          };
          const token = typeof body.access_token === 'string' ? body.access_token : '';
          const subTopic = topic.startsWith(PREFIX) ? topic.slice(PREFIX.length) : topic;
          if (body.config?.private !== true || !options.mayJoin(subTopic, token)) {
            reply(ws, frame, 'error', {
              reason: 'Unauthorized: You do not have permissions to read from this Channel topic',
            });
            return;
          }
          topics.set(subTopic, joinRef);
          reply(ws, frame, 'ok', {});
          return;
        }
        case 'phx_leave': {
          topics.delete(topic.startsWith(PREFIX) ? topic.slice(PREFIX.length) : topic);
          reply(ws, frame, 'ok', {});
          return;
        }
        default:
          // `access_token` (a refreshed token) and anything else: nothing to answer.
          return;
      }
    });
  });

  return {
    broadcast(topic, event, payload) {
      for (const [ws, topics] of members) {
        if (!topics.has(topic)) continue;
        const frame: Frame = [
          null,
          null,
          `${PREFIX}${topic}`,
          'broadcast',
          { type: 'broadcast', event, payload },
        ];
        ws.send(JSON.stringify(frame));
      }
    },
    dropAll() {
      for (const ws of members.keys()) ws.terminate();
      members.clear();
    },
    joined(topic) {
      let count = 0;
      for (const topics of members.values()) if (topics.has(topic)) count += 1;
      return count;
    },
  };
}
