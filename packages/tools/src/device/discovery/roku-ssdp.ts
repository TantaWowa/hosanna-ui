import dgram from 'dgram';
import http from 'http';

export interface RokuSsdpResponse {
  ip: string;
  location: string;
  usn?: string;
}

export interface RokuDeviceInfo {
  name: string;
  modelName?: string;
  serialNumber?: string;
}

export function parseSsdpResponse(message: Buffer | string): RokuSsdpResponse | null {
  const text = Buffer.isBuffer(message) ? message.toString('utf8') : message;
  const headers = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const index = line.indexOf(':');
    if (index < 0) continue;
    headers.set(line.slice(0, index).trim().toLowerCase(), line.slice(index + 1).trim());
  }

  const st = headers.get('st')?.toLowerCase();
  const location = headers.get('location');
  if (st !== 'roku:ecp' || !location) return null;

  try {
    const url = new URL(location);
    return {
      ip: url.hostname,
      location,
      usn: headers.get('usn'),
    };
  } catch {
    return null;
  }
}

export function parseRokuDeviceInfo(xml: string): RokuDeviceInfo {
  const friendlyName = readXmlTag(xml, 'friendly-device-name');
  const userName = readXmlTag(xml, 'user-device-name');
  const modelName = readXmlTag(xml, 'model-name');
  const serialNumber = readXmlTag(xml, 'serial-number');
  return {
    name: friendlyName || userName || modelName || serialNumber || 'Roku',
    modelName,
    serialNumber,
  };
}

export async function discoverRokus(options: { timeoutMs?: number } = {}): Promise<RokuSsdpResponse[]> {
  const timeoutMs = options.timeoutMs ?? 3000;
  const socket = dgram.createSocket('udp4');
  const responses = new Map<string, RokuSsdpResponse>();
  const search = [
    'M-SEARCH * HTTP/1.1',
    'HOST: 239.255.255.250:1900',
    'MAN: "ssdp:discover"',
    'MX: 3',
    'ST: roku:ecp',
    '',
    '',
  ].join('\r\n');

  return new Promise((resolve) => {
    const finish = () => {
      try {
        socket.close();
      } catch {
        // ignore close errors
      }
      resolve(Array.from(responses.values()));
    };

    socket.on('message', message => {
      const parsed = parseSsdpResponse(message);
      if (parsed) responses.set(parsed.ip, parsed);
    });
    socket.on('error', finish);
    socket.bind(() => {
      socket.setBroadcast(true);
      socket.send(search, 1900, '239.255.255.250');
      setTimeout(finish, timeoutMs);
    });
  });
}

export async function fetchRokuDeviceInfo(ip: string): Promise<RokuDeviceInfo | null> {
  return new Promise((resolve) => {
    const request = http.get(`http://${ip}:8060/query/device-info`, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        body += chunk;
      });
      response.on('end', () => {
        if (response.statusCode && response.statusCode >= 200 && response.statusCode < 300) {
          resolve(parseRokuDeviceInfo(body));
        } else {
          resolve(null);
        }
      });
    });
    request.setTimeout(1500, () => {
      request.destroy();
      resolve(null);
    });
    request.on('error', () => resolve(null));
  });
}

function readXmlTag(xml: string, tagName: string): string | undefined {
  const pattern = new RegExp(`<${tagName}>([^<]*)</${tagName}>`, 'i');
  const match = pattern.exec(xml);
  return match?.[1]?.trim() || undefined;
}
