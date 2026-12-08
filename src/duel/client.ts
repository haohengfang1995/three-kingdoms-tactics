import { DUEL_PATH, type ClientMsg, type ServerMsg } from './protocol';

/**
 * 瀏覽器端的好友對戰連線。第一次送訊息時才連線，連上前送的訊息會排隊。
 * 連線中斷後不會自動重連（第一版不做斷線重連），由畫面決定要不要重新建立。
 */
export class DuelClient {
  private ws: WebSocket | null = null;
  private queue: ClientMsg[] = [];

  constructor(
    private onMessage: (msg: ServerMsg) => void,
    private onClose: () => void,
  ) {}

  send(msg: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return;
    }
    this.queue.push(msg);
    if (!this.ws) this.connect();
  }

  close() {
    const ws = this.ws;
    this.ws = null;
    this.queue = [];
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
  }

  private connect() {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${DUEL_PATH}`);
    this.ws = ws;
    ws.onopen = () => {
      for (const msg of this.queue.splice(0)) ws.send(JSON.stringify(msg));
    };
    ws.onmessage = (e) => {
      try {
        this.onMessage(JSON.parse(String(e.data)) as ServerMsg);
      } catch (err) {
        console.error(err);
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.queue = [];
      this.onClose();
    };
  }
}
