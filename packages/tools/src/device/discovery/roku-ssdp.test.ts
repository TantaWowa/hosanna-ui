import { describe, it, expect } from 'vitest';

describe('roku-ssdp', () => {
  it('parses SSDP responses into Roku ECP locations', async () => {
    const { parseSsdpResponse } = await import('./roku-ssdp');

    expect(parseSsdpResponse(Buffer.from([
      'HTTP/1.1 200 OK',
      'CACHE-CONTROL: max-age=3600',
      'LOCATION: http://192.0.2.50:8060/',
      'ST: roku:ecp',
      'USN: uuid:roku:ecp:ABC123',
      '',
      '',
    ].join('\r\n')))).toEqual({
      ip: '192.0.2.50',
      location: 'http://192.0.2.50:8060/',
      usn: 'uuid:roku:ecp:ABC123',
    });
  });

  it('ignores non-Roku SSDP responses', async () => {
    const { parseSsdpResponse } = await import('./roku-ssdp');

    expect(parseSsdpResponse(Buffer.from([
      'HTTP/1.1 200 OK',
      'LOCATION: http://192.0.2.20:1234/',
      'ST: upnp:rootdevice',
      '',
      '',
    ].join('\r\n')))).toBeNull();
  });

  it('parses device-info xml into a readable device name', async () => {
    const { parseRokuDeviceInfo } = await import('./roku-ssdp');

    expect(parseRokuDeviceInfo(`
      <device-info>
        <friendly-device-name>Living Room Roku</friendly-device-name>
        <model-name>Roku Ultra</model-name>
        <serial-number>ABC123</serial-number>
      </device-info>
    `)).toEqual({
      name: 'Living Room Roku',
      modelName: 'Roku Ultra',
      serialNumber: 'ABC123',
    });
  });
});
