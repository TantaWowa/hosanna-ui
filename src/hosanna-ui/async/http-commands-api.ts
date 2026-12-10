import { JsonData } from './AsyncApi';

/**
 * Represents the arguments required to make an HTTP request.
 *
 * @property options - Configuration options for the HTTP request, including method, optional body, and optional headers.
 * @property options.method - The HTTP method to use (e.g., 'GET', 'POST').
 * @property options.body - Optional JSON data to include in the request body.
 * @property options.headers - Optional headers to include in the request.
 * @property url - The URL to which the HTTP request will be sent.
 */
export interface HttpArgs {
  options: {
    method: string;
    body?: JsonData;
    headers?: Record<string, string>;
  }
  url: string;
}

export interface HttpDownloadFileArgs {
  url: string;
  path: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface HttpDownloadFileResult {
  url: string;
  path: string;
  success: boolean;
  status?: number;
  error?: string;
}

/**
 * Enumeration of standard HTTP methods.
 *
 * @remarks
 * This enum defines the most commonly used HTTP methods for making requests to web servers.
 *
 * @enum {string}
 * @property {string} GET - Retrieve data from the server.
 * @property {string} POST - Submit data to be processed to the server.
 * @property {string} PUT - Update existing data on the server.
 * @property {string} DELETE - Remove data from the server.
 * @property {string} HEAD - Retrieve metadata about a resource.
 * @property {string} PATCH - Apply partial modifications to a resource.
 */
export enum HttpMethod {
  GET = 'GET',
  POST = 'POST',
  PUT = 'PUT',
  DELETE = 'DELETE',
  HEAD = 'HEAD',
  PATCH = 'PATCH'
}
