import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { WebSGNode } from './WebSGNode';

export class WebSocketClient extends WebSGNode {
  // ---- Static WebSocket States (RFC 6455)
  readonly STATE_CONNECTING = 0;
  readonly STATE_OPEN = 1;
  readonly STATE_CLOSING = 2;
  readonly STATE_CLOSED = 3;

  @sgField ready_state: number = this.STATE_CLOSED;
  @sgField protocols: string[] = [];
  @sgField headers: string[] = [];
  @sgField secure: boolean = false;
  @sgField buffer_size: number = 4096;
  @sgField log_level: string = 'INFO';

  // ---- Observables
  @sgField on_open: Record<string, JsonData> = {};
  @sgField on_close: string = '';
  @sgField on_message: Record<string, JsonData> = {};
  @sgField on_error: Record<string, JsonData> = {};

  @sgField open: string = '';
  @sgField send: string[] = [];
  @sgField close: unknown[] = [];

  private ws?: WebSocket;

  override get _subType(): string {
    return 'WebSocketClient';
  }

  constructor() {
    super();
    this.observeFieldScoped('open', this._handleOpen.bind(this));
    this.observeFieldScoped('send', this._handleSend.bind(this));
    this.observeFieldScoped('close', this._handleClose.bind(this));
  }

  private _handleOpen() {
    if (!this.open) return;

    try {
      this.ws = new WebSocket(this.open);
      this.ready_state = this.STATE_CONNECTING;

      this.ws.onopen = (event) => {
        this.ready_state = this.STATE_OPEN;
        this.on_open = { protocol: this.ws!.protocol as unknown as JsonData };
      };

      this.ws.onmessage = (event) => {
        this.on_message = { message: event.data };
      };

      this.ws.onclose = (event) => {
        this.ready_state = this.STATE_CLOSED;
        this.on_close = `${event.code} ${event.reason}`;
      };

      this.ws.onerror = (event) => {
        this.on_error = { error: event as JsonData };
      };
    } catch (error) {
      this.on_error = { error: error as JsonData };
    }
  }

  private _handleSend() {
    // console.debug('[WebSocketClient] _handleSend triggered, send array length:', this.send.length, 'ws:', !!this.ws, 'ready_state:', this.ready_state);
    if (!this.ws || this.ready_state !== this.STATE_OPEN) {
      console.warn('[WebSocketClient] Tried to send but socket not open, ready_state:', this.ready_state);
      return;
    }

    for (const message of this.send) {
      try {
        // console.debug('[WebSocketClient] Sending message, length:', message.length);
        this.ws.send(message);
        // console.debug('[WebSocketClient] Message sent successfully');
      } catch (error) {
        console.error('[WebSocketClient] Send error:', error);
        this.on_error = { error: error as JsonData };
      }
    }

    this.send.length = 0;
  }

  private _handleClose() {
    if (!this.ws) return;

    try {
      this.ws.close();
    } catch (error) {
      this.on_error = { error: error as JsonData };
    }

    this.close = [];
  }

  override render(): void { }
  override mount(): void { }
  override unmount(): void {
    this.ws?.close();
  }
}
