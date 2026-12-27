import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import type { MatchEvent } from '../../shared/types';
import type { DataStore } from './storage';
import type { EventHub } from './hub';

const MAX_BUFFERED_BYTES = 2 * 1024 * 1024;
const HEARTBEAT_MS = 30_000;

interface AliveSocket extends WebSocket {
  isAlive?: boolean;
}

function rejectUpgrade(socket: Duplex, status: number, message: string): void {
  if (socket.destroyed) return;
  socket.write(
    `HTTP/1.1 ${status} ${message}\r\nContent-Type: text/plain\r\nConnection: close\r\nContent-Length: ${Buffer.byteLength(message)}\r\n\r\n${message}`,
  );
  socket.destroy();
}

function parseSince(raw: string | null): number | null | 'invalid' {
  if (raw === null || raw === '') return null;
  if (!/^\d+$/.test(raw)) return 'invalid';
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) return 'invalid';
  return value;
}

export interface WsAttachment {
  close: () => Promise<void>;
}

export function attachWebSocket(server: Server, store: DataStore, hub: EventHub): WsAttachment {
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 16 * 1024 });

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    let url: URL;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }
    if (url.pathname !== '/ws') {
      rejectUpgrade(socket, 404, 'Not Found');
      return;
    }

    const matchId = url.searchParams.get('matchId');
    if (!matchId) {
      rejectUpgrade(socket, 400, 'matchId is required');
      return;
    }
    const since = parseSince(url.searchParams.get('since'));
    if (since === 'invalid') {
      rejectUpgrade(socket, 400, 'since must be a non-negative integer');
      return;
    }

    // Storage may be asynchronous (PostgreSQL), so validate the match before upgrading.
    void (async () => {
      try {
        const row = await store.getMatchRow(matchId);
        if (socket.destroyed) return;
        if (!row) {
          rejectUpgrade(socket, 404, 'Match not found');
          return;
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          onConnection(ws, matchId, since);
        });
      } catch (err) {
        console.error('[ws] match lookup failed:', err);
        rejectUpgrade(socket, 500, 'Internal Server Error');
      }
    })();
  };

  const onConnection = (ws: AliveSocket, matchId: string, since: number | null): void => {
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    // Read phase: subscribe first, buffer live events, replay storage, then flush.
    // This closes the race where a ball is stored between the replay query and the live subscription.
    let replaying = true;
    let closed = false;
    let lastSentSeq = 0;
    const buffered: Array<{ event: MatchEvent; raw: string }> = [];

    const sendRaw = (raw: string): boolean => {
      if (closed || ws.readyState !== WebSocket.OPEN) return false;
      if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
        // A fan on a very slow link must not grow server memory without limit.
        ws.close(1013, 'Slow consumer');
        return false;
      }
      try {
        ws.send(raw);
        return true;
      } catch {
        return false;
      }
    };

    let subscription: ReturnType<EventHub['subscribe']> | null = null;

    const handleEvent = (event: MatchEvent, raw: string): void => {
      if (closed) return;
      if (replaying) {
        buffered.push({ event, raw });
        return;
      }
      if (event.type === 'ball') {
        if (event.seq <= lastSentSeq) return;
        lastSentSeq = event.seq;
      }
      sendRaw(raw);
    };

    const cleanup = (): void => {
      if (closed) return;
      closed = true;
      subscription?.unsubscribe();
      subscription = null;
      buffered.length = 0;
    };

    ws.on('close', cleanup);
    ws.on('error', () => {
      cleanup();
      try {
        ws.terminate();
      } catch {
        // ignore
      }
    });
    // Clients do not need to send anything. Ignore stray text frames.
    ws.on('message', () => undefined);

    try {
      subscription = hub.subscribe(matchId, handleEvent);
    } catch (err) {
      console.error('[ws] subscribe failed:', err);
      ws.close(1011, 'Realtime unavailable');
      return;
    }

    void (async () => {
      try {
        await subscription!.ready;
        if (closed || ws.readyState !== WebSocket.OPEN) {
          subscription?.unsubscribe();
          return;
        }

        // Read the newest stored sequence only to clamp a future "since". Live balls keep flowing.
        const newestAtConnect = await store.getMaxSeq(matchId);
        if (closed || ws.readyState !== WebSocket.OPEN) {
          subscription?.unsubscribe();
          return;
        }
        lastSentSeq = since === null ? 0 : Math.min(since, newestAtConnect);

        if (since !== null) {
          const missed = await store.getBallsSince(matchId, since);
          for (const ball of missed) {
            if (closed || ws.readyState !== WebSocket.OPEN) return;
            if (ball.seq <= lastSentSeq) continue;
            if (!sendRaw(JSON.stringify(ball))) return;
            lastSentSeq = ball.seq;
          }
        }

        replaying = false;
        const pending = buffered.splice(0, buffered.length);
        for (const item of pending) {
          if (closed || ws.readyState !== WebSocket.OPEN) return;
          if (item.event.type === 'ball') {
            if (item.event.seq <= lastSentSeq) continue;
            lastSentSeq = item.event.seq;
          }
          sendRaw(item.raw);
        }
      } catch (err) {
        console.error('[ws] replay failed:', err);
        if (!closed) ws.close(1011, 'Replay failed');
      }
    })();
  };

  server.on('upgrade', onUpgrade);

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      const ws = client as AliveSocket;
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        // ignore
      }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  return {
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(heartbeat);
        server.off('upgrade', onUpgrade);
        for (const client of wss.clients) {
          try {
            client.terminate();
          } catch {
            // ignore
          }
        }
        wss.close(() => resolve());
      }),
  };
}
