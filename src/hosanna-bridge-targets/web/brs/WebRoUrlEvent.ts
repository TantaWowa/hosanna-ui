import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { ISGROURLEvent } from '@hs-src/hosanna-bridge-core/brs-api';
// import { WebBrsComponent } from './WebBrsComponent';

export class WebRoUrlEvent implements ISGROURLEvent {
  private id: number;
  private responseCode: number;
  private responseString: string;
  private failureReason: string;
  private headers: Record<string, string>;
  private targetIp: string;

  protected device!: IHosannaDevice;


  constructor(
    id: number,
    response: string,
    status: number,
    statusText: string,
    headers: Record<string, string>
  ) {
    // super('roUrlEvent');
    this.id = id;
    this.responseCode = status;
    this.failureReason = statusText;
    this.responseString = response;
    this.headers = this.extractHeaders(headers);
    this.targetIp = ""; // Stubbed; to be set as needed or passed in`
  }

  private extractHeaders(headers: Record<string, string>): Record<string, string> {
    const headerObj: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers)) {
      headerObj[key] = value;
    }
    return headerObj;
  }

  /** Returns the type of event. (1 = transfer complete) */
  GetInt(): number {
    return 1; // Hardcoded as transfer complete
  }

  /** Returns the protocol response code associated with this event. */
  GetResponseCode(): number {
    return this.responseCode;
  }

  /** Returns a description of the failure that occurred. */
  GetFailureReason(): string {
    return this.failureReason;
  }

  /** Returns the response body as a string for completed requests. */
  GetString(): string {
    return this.responseString;
  }

  /** Returns a unique identifier for the source of the event. */
  GetSourceIdentity(): number {
    return this.id;
  }

  /** Returns all response headers as a single associative array. */
  GetResponseHeaders(): Record<string, string> {
    // Only return headers if the status code is 2xx
    return this.responseCode >= 200 && this.responseCode < 300
      ? this.headers
      : {};
  }

  /** Returns headers as an array of associative arrays, each with a single key-value pair
   * Irrespective of response code. */
  GetResponseHeadersArray(): Array<Record<string, string>> {
    const headersArray: Array<Record<string, string>> = [];
    if (this.responseCode >= 200 && this.responseCode < 300) {
      Object.entries(this.headers).forEach(([key, value]) => {
        headersArray.push({ [key]: value });
      });
    }
    return headersArray;
  }

  /** Returns the IP address of the target, if known. */
  GetTargetIpAddress(): string {
    return this.targetIp;
  }
}