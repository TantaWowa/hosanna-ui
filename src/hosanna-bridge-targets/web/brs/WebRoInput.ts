import { ISGROInput } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';
import { WebRoMessagePort } from './WebRoMessagePort';

export class WebRoInput extends WebBrsComponent implements ISGROInput {
  private port?: WebRoMessagePort;

  constructor() {
    super("roInput");
  }

  // Registers a channel to receive roInput transport events, which are voice commands sent via the Roku remote control, Roku mobile app, or a virtual assistant such as Amazon Alexa or Google Assistant
  EnableTransportEvents(): boolean {
    return true;
  };

  // Marks a transport command as handled, unhandled, or handled with an error
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  EventResponse(aa: any): boolean {
    // TODO: Generate the event
    // FIXME
    // FIXME
    // FIXME
    return true
  };

  // Returns the message port (if any) currently associated with the object
  GetMessagePort() {
    return this.port;
  };

  // Sets the roMessagePort to be used for all events from the screen
  SetMessagePort(port: WebRoMessagePort) {
    this.port = port;
  }
};