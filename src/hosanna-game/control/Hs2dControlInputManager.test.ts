import { describe, expect, it, vi } from 'vitest';
import { Hs2dControlInputManager } from './Hs2dControlInputManager';
import type { Hs2dControlServer, Hs2dControlServerEvent, Hs2dControlServerResponse } from './Hs2dControlProtocol';

class FakeControlServer implements Hs2dControlServer {
  readonly name = 'fake';
  readonly sent: Array<{ connectionId: string; response: Hs2dControlServerResponse }> = [];
  readonly closed: string[] = [];
  readonly events: Hs2dControlServerEvent[] = [];
  started = false;
  token = '';
  port = 0;
  presentationId = '';

  start(options: { sessionToken: string; port: number }): void {
    this.started = true;
    this.token = options.sessionToken;
    this.port = options.port;
  }

  stop(): void {
    this.started = false;
  }

  drainEvents(): Hs2dControlServerEvent[] {
    return this.events.splice(0);
  }

  send(connectionId: string, response: Hs2dControlServerResponse): void {
    this.sent.push({ connectionId, response });
  }

  closeConnection(connectionId: string): void {
    this.closed.push(connectionId);
  }

  getHttpOrigin(): string {
    return 'http://192.0.2.10:' + String(this.port || 49280);
  }

  getWebSocketUrl(sessionToken: string): string {
    return 'ws://192.0.2.10:' + String(this.port || 49280) + '/ws?session=' + sessionToken;
  }

  setControllerPresentation(presentation?: { id: string }): void {
    this.presentationId = presentation?.id ?? '';
  }
}

describe('Hs2dControlInputManager', () => {
  it('assigns first free player slots and rejects the fifth controller', () => {
    const server = new FakeControlServer();
    const manager = new Hs2dControlInputManager({ server, sessionToken: 'abc', port: 49281, now: () => 1000 });

    manager.start();
    for (let i = 0; i < 5; i++) {
      server.events.push({ type: 'message', connectionId: 'c' + i, message: { type: 'hello', deviceId: 'd' + i } });
    }
    manager._tick(16);

    expect(manager.getPlayers().map(player => player.playerIndex)).toEqual([0, 1, 2, 3]);
    expect(server.sent[0].response).toMatchObject({ type: 'paired', playerIndex: 0 });
    expect(server.sent[server.sent.length - 1].response).toMatchObject({ type: 'rejected', reason: 'full' });
    expect(manager.getPairingUrl()).toBe('http://192.0.2.10:49281/controller?session=abc');
  });

  it('reconnects duplicate devices to their original player slot', () => {
    const server = new FakeControlServer();
    const manager = new Hs2dControlInputManager({ server, sessionToken: 'abc', now: () => 1000 });

    manager.start();
    server.events.push({ type: 'message', connectionId: 'first', message: { type: 'hello', deviceId: 'device-1' } });
    manager._tick(16);
    server.events.push({ type: 'disconnect', connectionId: 'first' });
    manager._tick(16);
    server.events.push({ type: 'message', connectionId: 'second', message: { type: 'hello', deviceId: 'device-1' } });
    manager._tick(16);

    expect(manager.getPlayers()).toEqual([
      expect.objectContaining({ playerIndex: 0, deviceId: 'device-1', connectionId: 'second', connected: true }),
    ]);
  });

  it('converts controller input into GameInput with player metadata', () => {
    const server = new FakeControlServer();
    const manager = new Hs2dControlInputManager({ server, sessionToken: 'abc', now: () => 1234 });

    manager.start();
    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'hello', deviceId: 'd1', requestedPlayerIndex: 2 } });
    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'input', control: 'leftStick', phase: 'axis', x: -0.5, y: 0.25, value: 0.56 } });
    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'input', control: 'a', phase: 'press' } });
    manager._tick(16);

    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({
        button: 'leftStick',
        held: true,
        sourceAdapter: 'pairedControlsInput',
        deviceType: 'touch',
        deviceId: 'd1',
        playerIndex: 2,
        axis: expect.objectContaining({ name: 'leftStick', x: -0.5, y: 0.25 }),
      }),
      expect.objectContaining({
        button: 'ok',
        press: true,
        playerIndex: 2,
      }),
    ]);
  });

  it('preserves custom controls and publishes per-player presentation state', () => {
    const server = new FakeControlServer();
    const manager = new Hs2dControlInputManager({ server, sessionToken: 'abc', now: () => 1234 });
    manager.start();
    manager.setControllerPresentation({
      id: 'dungeon',
      renderHtml: () => '<main></main>',
      getState: index => ({ hero: index + 1, health: 9 }),
      motion: { control: 'steering', rangeDegrees: 42 },
      buttonLabels: { a: 'Gas', b: 'Brake' },
    });
    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'hello', deviceId: 'd1' } });
    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'input', control: 'attack', phase: 'press' } });
    manager._tick(16);
    manager.publishControllerPresentation();

    expect(server.presentationId).toBe('dungeon');
    expect(manager.drainInputs()[0]).toMatchObject({ button: 'ok', control: 'attack', press: true });
    expect(server.sent).toEqual(expect.arrayContaining([
      expect.objectContaining({ response: expect.objectContaining({ type: 'paired', presentation: { id: 'dungeon', state: { hero: 1, health: 9 }, motion: { control: 'steering', rangeDegrees: 42 }, buttonLabels: { a: 'Gas', b: 'Brake' } } }) }),
      expect.objectContaining({ response: expect.objectContaining({ type: 'presentation', presentation: { id: 'dungeon', state: { hero: 1, health: 9 }, motion: { control: 'steering', rangeDegrees: 42 }, buttonLabels: { a: 'Gas', b: 'Brake' } } }) }),
    ]));

    manager.setControllerPresentation();

    expect(server.presentationId).toBe('');
    expect(server.sent[server.sent.length - 1]).toEqual({
      connectionId: 'c1',
      response: { type: 'presentation', clearPresentation: true },
    });
  });

  it('extracts normalized and raw gyroscope data into GameInput', () => {
    const server = new FakeControlServer();
    const manager = new Hs2dControlInputManager({ server, sessionToken: 'abc', now: () => 1234 });
    manager.start();
    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'hello', deviceId: 'phone' } });
    server.events.push({
      type: 'message', connectionId: 'c1', message: {
        type: 'input', control: 'steering', phase: 'axis', x: -0.4, value: 0.4,
        motion: { orientationBeta: 18, rotationGamma: -3.5, interval: 16, screenOrientation: 90 },
      },
    });
    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'input', control: 'steering', phase: 'release', x: 0, y: 0, value: 0 } });
    manager._tick(16);

    const inputs = manager.drainInputs();
    expect(inputs[0]).toMatchObject({
      button: 'leftStick',
      control: 'steering',
      axis: { name: 'steering', x: -0.4, value: 0.4 },
      motion: { orientationBeta: 18, rotationGamma: -3.5, interval: 16, screenOrientation: 90 },
    });
    expect(inputs[1]).toMatchObject({
      button: 'leftStick', control: 'steering', release: true,
      axis: { name: 'steering', x: 0, y: 0, value: 0 },
    });
  });

  it('stores immutable character assignments and routes paired slots to game players', () => {
    const manager = new Hs2dControlInputManager({ server: new FakeControlServer(), sessionToken: 'abc' });
    manager.setPlayerAssignments([
      { playerIndex: 0, characterId: 'warrior', controller: { kind: 'remote', id: 'remote', label: 'R' } },
      { playerIndex: 1, characterId: 'mage', controller: { kind: 'paired', id: 'phone-1', label: 'C1', controllerSlot: 0 } },
    ]);
    const assignments = manager.getPlayerAssignments();
    assignments[1].characterId = 'changed';
    expect(manager.getPlayerAssignments()[1].characterId).toBe('mage');
    expect(manager.getGamePlayerIndexForControllerSlot(0)).toBe(1);
  });

  it('reuses two borrowed input buffers across controller frames', () => {
    const server = new FakeControlServer();
    const manager = new Hs2dControlInputManager({ server, sessionToken: 'abc', now: () => 1234 });
    manager.start();
    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'hello', deviceId: 'd1' } });
    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'input', control: 'a', phase: 'press' } });
    manager._tick(16);
    const first = manager.drainInputs();

    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'input', control: 'a', phase: 'release' } });
    manager._tick(16);
    const second = manager.drainInputs();
    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'input', control: 'a', phase: 'press' } });
    manager._tick(16);
    const third = manager.drainInputs();

    expect(first).not.toBe(second);
    expect(third).toBe(first);
    expect(third).toEqual([expect.objectContaining({ button: 'ok', press: true })]);
  });

  it('removes players and resets sessions', () => {
    const now = vi.fn(() => 2000);
    const server = new FakeControlServer();
    const manager = new Hs2dControlInputManager({ server, sessionToken: 'abc', now });

    manager.start();
    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'hello', deviceId: 'd1' } });
    manager._tick(16);
    manager.setPlayerAssignments([
      { playerIndex: 1, characterId: 'mage', controller: { kind: 'paired', id: 'd1', label: 'C1', controllerSlot: 0 } },
    ]);

    expect(manager.removePlayer(0)).toBe(true);
    expect(server.closed).toEqual(['c1']);
    expect(manager.getPlayers()).toEqual([]);
    expect(manager.getPlayerAssignments()).toEqual([]);

    server.events.push({ type: 'message', connectionId: 'c2', message: { type: 'hello', deviceId: 'd2' } });
    manager._tick(16);
    manager.setPlayerAssignments([
      { playerIndex: 1, characterId: 'mage', controller: { kind: 'paired', id: 'phone-2', label: 'C2', controllerSlot: 0 } },
    ]);
    manager.resetPairings();

    expect(manager.getPlayers()).toEqual([]);
    expect(manager.getPlayerAssignments()).toEqual([]);
    expect(manager.hasPlayerAssignments()).toBe(false);
    expect(server.started).toBe(true);
    expect(server.token).not.toBe('abc');
  });

  it('clears a departed device assignment before its controller slot is reused', () => {
    const server = new FakeControlServer();
    const manager = new Hs2dControlInputManager({ server, sessionToken: 'abc' });
    manager.start();
    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'hello', deviceId: 'phone-1' } });
    manager._tick(16);
    manager.setPlayerAssignments([
      { playerIndex: 2, characterId: 'mage', controller: { kind: 'paired', id: 'phone-1', label: 'C1', controllerSlot: 0 } },
    ]);

    server.events.push({ type: 'message', connectionId: 'c1', message: { type: 'leave' } });
    server.events.push({ type: 'message', connectionId: 'c2', message: { type: 'hello', deviceId: 'phone-2' } });
    manager._tick(16);

    expect(manager.getPlayers()).toEqual([expect.objectContaining({ playerIndex: 0, deviceId: 'phone-2' })]);
    expect(manager.getPlayerAssignments()).toEqual([]);
    expect(manager.getGamePlayerIndexForControllerSlot(0)).toBeUndefined();

    manager.setPlayerAssignments([
      { playerIndex: 3, characterId: 'rogue', controller: { kind: 'paired', id: 'phone-2', label: 'C2', controllerSlot: 0 } },
    ]);
    manager.stop();
    expect(manager.getPlayerAssignments()).toEqual([]);
    expect(manager.getGamePlayerIndexForControllerSlot(0)).toBeUndefined();
  });
});
