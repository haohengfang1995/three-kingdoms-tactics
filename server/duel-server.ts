import { networkInterfaces } from 'node:os';
import type { AddressInfo } from 'node:net';
import type { Plugin } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import type { ClientMsg, ServerMsg } from '../src/duel/protocol';
import type { Conn, DuelRooms } from '../src/duel/rooms';

/** 和 src/duel/protocol.ts 的 DUEL_PATH 相同；設定檔不能直接載入引擎（引擎會載入圖片與 .md），所以另外寫一份 */
const DUEL_PATH = '/duel-ws';

/** 這台電腦在區網中的 IPv4 位址 */
function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a!.address);
}

/**
 * 好友對戰伺服器：在 Vite 開發伺服器的 /duel-ws 掛上 WebSocket。
 * 房間邏輯在 src/duel/rooms.ts，透過 ssrLoadModule 載入，才能使用引擎的圖片與 .md 匯入。
 * 修改 rooms.ts 或引擎後要重新啟動 npm run dev，進行中的房間會消失。
 */
export function duelServer(): Plugin {
  return {
    name: 'duel-server',
    apply: 'serve',
    configureServer(server) {
      const httpServer = server.httpServer;
      if (!httpServer) return;
      const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
      let rooms: Promise<DuelRooms> | null = null;
      const getRooms = () =>
        (rooms ??= server.ssrLoadModule('/src/duel/rooms.ts').then(
          (m) => new (m.DuelRooms as typeof DuelRooms)(),
          (e) => {
            // 載入失敗（例如開發中有語法錯誤）時不要留著失敗結果，下一次連線會重新載入
            rooms = null;
            throw e;
          },
        ));

      httpServer.on('upgrade', (req, socket, head) => {
        if (req.url !== DUEL_PATH) return;
        wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
      });

      wss.on('connection', async (ws: WebSocket) => {
        const conn: Conn = {
          send(msg: ServerMsg) {
            if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
          },
        };
        // 訊息可能在房間邏輯載入完成前就到，先排隊
        const pending: ClientMsg[] = [];
        let ready: DuelRooms | null = null;
        const handle = (r: DuelRooms, msg: ClientMsg) => {
          try {
            r.handle(conn, msg);
          } catch (e) {
            server.config.logger.error(`[duel] ${e instanceof Error ? e.stack : e}`);
            conn.send({ t: 'error', message: '伺服器發生錯誤' });
          }
        };
        ws.on('message', (data) => {
          let msg: ClientMsg;
          try {
            msg = JSON.parse(String(data));
          } catch {
            return;
          }
          if (ready) handle(ready, msg);
          else pending.push(msg);
        });
        ws.on('close', () => {
          // 房間邏輯還沒載入成功時，這條連線也不可能在房間裡，不必處理
          ready?.disconnect(conn);
        });

        const port = (httpServer.address() as AddressInfo | null)?.port;
        conn.send({ t: 'hello', hosts: port ? lanAddresses().map((ip) => `${ip}:${port}`) : [] });
        try {
          ready = await getRooms();
        } catch (e) {
          server.config.logger.error(`[duel] 載入房間邏輯失敗：${e instanceof Error ? e.stack : e}`);
          conn.send({ t: 'error', message: '伺服器無法載入對戰邏輯' });
          ws.close();
          return;
        }
        // 載入期間已經斷線就不處理排隊的訊息，避免替關掉的連線開房
        if (ws.readyState !== WebSocket.OPEN) return;
        for (const msg of pending.splice(0)) handle(ready, msg);
      });
    },
  };
}
