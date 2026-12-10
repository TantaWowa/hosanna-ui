
import { crc32 } from "crc";
import { ISGROByteArray } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';
import { getCurrentWebFileSystem, WebFileSystem } from '../device/WebFileSystem';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

export class WebRoByteArray extends WebBrsComponent implements ISGROByteArray {


  private elements: Uint8Array;
  private resizable: boolean;
  private maxSize: number;
  private enumIndex: number;

  constructor(elementsParam?: Uint8Array) {
    super("WebRoByteArray");
    this.elements = elementsParam ?? new Uint8Array();
    this.resizable = true; // Default to resizable2
    this.maxSize = this.elements.length;
    this.enumIndex = this.elements.length > 0 ? 0 : -1;
  }

  // Implementing ISGROByteArray interface methods

  // Read file and load into the byte array
  ReadFile(path: string, start_pos: number = 0, length: number = -1): boolean {
    try {
      const array = this.readFromFile(path, start_pos, length);
      if (this.resizable || array.length <= this.maxSize) {
        this.elements = array;
        return true;
      }
    } catch (error) {
      console.error(`Error reading file: ${error}`);
      return false;
    }
    return false;
  }

  // Write byte array to file
  WriteFile(path: string, start_index: number = 0, length: number = -1): boolean {
    try {
      const data = this.elements.slice(start_index, length > 0 ? start_index + length : undefined);
      return this.writeToFile(path, data);
    } catch (error) {
      console.error(`Error writing file: ${error}`);
      return false;
    }
  }

  // Append byte array content to file
  AppendFile(path: string, start_pos: number = 0, length: number = -1): boolean {
    try {
      const data = this.elements.slice(start_pos, length > 0 ? start_pos + length : undefined);
      return this.appendToFile(path, data);
    } catch (error) {
      console.error(`Error appending file: ${error}`);
      return false;
    }
  }

  // Convert byte array to ASCII string
  ToAsciiString(): string {
    return new TextDecoder("utf-8").decode(this.elements);
  }

  // Convert ASCII string to byte array
  FromAsciiString(s: string): void {
    this.elements = new TextEncoder().encode(s);
  }

  // Convert byte array to Base64 string
  ToBase64String(): string {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(this.elements).toString("base64");
    }
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < this.elements.length; i += chunkSize) {
      binary += String.fromCharCode(...this.elements.slice(i, i + chunkSize));
    }
    return btoa(binary);
  }

  // Convert Base64 string to byte array
  FromBase64String(s: string): void {
    this.elements = Uint8Array.from(Buffer.from(s, "base64"));
  }

  // Convert byte array to hexadecimal string
  ToHexString(): string {
    return Buffer.from(this.elements).toString("hex").toUpperCase();
  }

  // Convert hexadecimal string to byte array
  FromHexString(hexstring: string): void {
    this.elements = Uint8Array.from(Buffer.from(hexstring, "hex"));
  }

  // Get CRC32 checksum of the byte array
  GetCRC32(start: number = 0, length: number = -1): number {
    const data = this.elements.slice(start, length > 0 ? start + length : undefined);
    return crc32(Buffer.from(data));
  }

  // Get signed byte from the array
  GetSignedByte(index: number): number {
    return (this.elements[index] << 24) >> 24;
  }

  // Get signed long from the array
  GetSignedLong(index: number): number {
    const dataView = new DataView(this.elements.buffer, index * 4, 4);
    return dataView.getInt32(0, true); // Assuming little-endian
  }

  // Check if the CPU is little-endian
  IsLittleEndianCPU(): boolean {
    return new Uint8Array(new Uint32Array([0x11223344]).buffer)[0] === 0x44;
  }

  // Set resize capabilities
  SetResize(min_size: number, auto_resize: boolean): void {
    this.maxSize = Math.max(min_size, this.elements.length);
    this.resizable = auto_resize;
  }

  // Array operations

  Push(byte: number): void {
    if (this.resizable || this.elements.length < this.maxSize) {
      const newArray = new Uint8Array(this.elements.length + 1);
      newArray.set(this.elements);
      newArray[this.elements.length] = byte;
      this.elements = newArray;
    }
  }

  Pop(): number | undefined {
    const byte = this.elements[this.elements.length - 1];
    this.elements = this.elements.slice(0, -1);
    return byte;
  }

  Shift(): number | undefined {
    const byte = this.elements[0];
    this.elements = this.elements.slice(1);
    return byte;
  }

  Unshift(byte: number): void {
    const newArray = new Uint8Array(this.elements.length + 1);
    newArray[0] = byte;
    newArray.set(this.elements, 1);
    this.elements = newArray;
  }

  Clear(): void {
    this.elements = new Uint8Array();
    this.enumIndex = -1;
  }

  Count(): number {
    return this.elements.length;
  }

  Peek(): number | undefined {
    return this.elements[this.elements.length - 1];
  }

  Append(array: WebRoByteArray): void {
    const newArray = new Uint8Array(this.elements.length + array.elements.length);
    newArray.set(this.elements);
    newArray.set(array.elements, this.elements.length);
    this.elements = newArray;
  }

  // Implement missing methods from ISGIEnum, ISGIArrayGet, ISGIArraySet

  Delete(index: number): boolean {
    if (index >= 0 && index < this.elements.length) {
      const newArray = new Uint8Array(this.elements.length - 1);
      newArray.set(this.elements.slice(0, index));
      newArray.set(this.elements.slice(index + 1), index);
      this.elements = newArray;
      return true;
    }
    return false;
  }

  GetEntry(index: number): number | undefined {
    return this.elements[index] ?? undefined;
  }

  SetEntry(index: number, value: number): void {
    if (index >= 0 && index < this.elements.length) {
      this.elements[index] = value;
    } else if (this.resizable) {
      const newArray = new Uint8Array(index + 1);
      newArray.set(this.elements);
      newArray[index] = value;
      this.elements = newArray;
    }
  }

  IsEmpty(): boolean {
    return this.elements.length === 0;
  }

  IsNext(): boolean {
    return this.enumIndex >= 0 && this.enumIndex < this.elements.length;
  }

  Next(): number | undefined {
    if (this.IsNext()) {
      const value = this.elements[this.enumIndex];
      this.enumIndex++;
      return value;
    }
    return undefined;
  }

  Reset(): void {
    this.enumIndex = this.elements.length > 0 ? 0 : -1;
  }

  // Helper methods for file handling

  private readFromFile(path: string, start_pos: number, length: number): Uint8Array {
    const fileData = this.resolveFileSystem()?.readBytes(path);
    if (!fileData) {
      throw new Error(`File not found or bytes not ready: ${path}`);
    }
    return fileData.slice(start_pos, length > 0 ? start_pos + length : undefined);
  }

  private writeToFile(path: string, data: Uint8Array): boolean {
    const fileSystem = this.resolveFileSystem();
    if (!fileSystem) {
      throw new Error('Web file system is not available');
    }
    return fileSystem.writeBytes(path, data);
  }

  private appendToFile(path: string, data: Uint8Array): boolean {
    const fileSystem = this.resolveFileSystem();
    if (!fileSystem) {
      throw new Error('Web file system is not available');
    }
    const existing = fileSystem.readBytes(path) || new Uint8Array();
    const combined = new Uint8Array(existing.length + data.length);
    combined.set(existing);
    combined.set(data, existing.length);
    return fileSystem.writeBytes(path, combined);
  }

  private resolveFileSystem(): WebFileSystem | undefined {
    try {
      const fileSystem = AppUtils.resolve<WebFileSystem>('fileSystem', false);
      if (fileSystem) return fileSystem;
    } catch {
      // Source-linked modules may have a separate AppUtils static identity.
    }
    return getCurrentWebFileSystem();
  }

  //implement slice method
  Slice(start: number, end?: number): WebRoByteArray {
    //FIXME: not finished
    return new WebRoByteArray(this.elements.slice(start, end));
  }

  getByteArray(): Uint8Array {
    return this.elements;
  }

  // getByteArrayBuffer(): WithImplicitCoercion<ArrayBuffer | SharedArrayBuffer> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getByteArrayBuffer(): any {
    //FIXME: not finished
    return this.elements.buffer;
  }
}
