/* eslint-disable @typescript-eslint/no-explicit-any */
import { VirtualRoMessagePort } from '../../web/brs/VirtualRoMessagePort';

export function isWebRoMessagePort(port: any): port is WebRoMessagePort {
  // Check if the object has specific properties/methods that are unique to WebRoMessagePort
  return port && typeof port === 'object' && typeof port.pushMessage === 'function';
}

export class WebRoMessagePort extends VirtualRoMessagePort {
}