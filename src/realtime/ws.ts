import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { authenticateBearerToken } from '../middleware/auth.ts';

export type SyncResource =
  | 'tables'
  | 'orders'
  | 'bills'
  | 'purchases'
  | 'expenses'
  | 'incomes'
  | 'menu'
  | 'employees'
  | 'loyalty'
  | 'offers'
  | 'settings';

export interface BroadcastEvent {
  type: 'sync' | 'print:bill' | 'connected';
  resource?: SyncResource;
  resources?: SyncResource[];
  billId?: number;
  billNumber?: string;
  actorName?: string;
  timestamp: string;
}

let wssInstance: WebSocketServer | null = null;

export function attachWebSocketServer(server: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });
  wssInstance = wss;

  server.on('upgrade', async (request, socket, head) => {
    try {
      const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws') {
        return;
      }

      const token = url.searchParams.get('token') || '';
      const actor = await authenticateBearerToken(token).catch(() => null);
      if (!actor) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        (ws as WebSocket & { actorName?: string }).actorName = actor.name;
        wss.emit('connection', ws, request);
      });
    } catch (err) {
      console.error('WS upgrade error:', err);
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    const hello: BroadcastEvent = {
      type: 'connected',
      timestamp: new Date().toISOString(),
    };
    ws.send(JSON.stringify(hello));

    ws.on('error', (err) => {
      console.error('WebSocket client error:', err);
    });
  });

  return wss;
}

export function broadcastSync(
  resources: SyncResource[],
  actorName?: string,
  extra?: { type?: 'sync' | 'print:bill'; billId?: number; billNumber?: string }
) {
  if (!wssInstance) return;
  const payload: BroadcastEvent = {
    type: extra?.type ?? 'sync',
    resources,
    billId: extra?.billId,
    billNumber: extra?.billNumber,
    actorName,
    timestamp: new Date().toISOString(),
  };
  const msg = JSON.stringify(payload);
  for (const client of wssInstance.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}
