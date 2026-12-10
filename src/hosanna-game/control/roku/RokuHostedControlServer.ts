import type {
  Hs2dControlServer,
  Hs2dControlServerEvent,
  Hs2dControlServerResponse,
  Hs2dControlServerStartOptions,
} from '../Hs2dControlProtocol';

declare function RokuControlHttpServer(): {
  start(options: Hs2dControlServerStartOptions): void;
  stop(): void;
  run(): void;
  drain_events(): Hs2dControlServerEvent[];
  send(connectionId: string, response: Hs2dControlServerResponse): void;
  close_connection(connectionId: string): void;
  get_http_origin(): string;
  get_websocket_url(sessionToken: string): string;
};

export class RokuHostedControlServer implements Hs2dControlServer {
  readonly name = 'rokuHostedControl';
  private readonly server = RokuControlHttpServer();

  start(options: Hs2dControlServerStartOptions): void {
    this.server.start(options);
  }

  stop(): void {
    this.server.stop();
  }

  _tick(_deltaMs: number): void {
    this.server.run();
  }

  drainEvents(): Hs2dControlServerEvent[] {
    return this.server.drain_events();
  }

  send(connectionId: string, response: Hs2dControlServerResponse): void {
    this.server.send(connectionId, response);
  }

  closeConnection(connectionId: string): void {
    this.server.close_connection(connectionId);
  }

  getHttpOrigin(): string {
    return this.server.get_http_origin();
  }

  getWebSocketUrl(sessionToken: string): string {
    return this.server.get_websocket_url(sessionToken);
  }
}

