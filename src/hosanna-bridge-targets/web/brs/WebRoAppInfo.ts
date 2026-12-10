import { ISGROAppInfo } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from "./WebBrsComponent";

export class WebRoAppInfo extends WebBrsComponent implements ISGROAppInfo {

  constructor(private manifest: Record<string, string> = {}, private developerId: string = "dev") {
    super("roAppInfo");
  }

  /** Returns the app's channel ID. */
  GetID(): string {
    return this.manifest["id"] || "dev";
  }

  /** Returns true if the application is sideloaded, i.e. the channel ID is "dev". */
  IsDev(): boolean {
    const id = this.manifest["id"] || "dev";
    return id === "dev";
  }

  /** Returns the app's developer ID, or the keyed developer ID if the application is sideloaded. */
  GetDevID(): string {
    return this.developerId;
  }

  /** Returns the conglomerate version from the manifest as formatted major_version + minor_version + build_version. */
  GetVersion(): string {
    return this.manifest["version"] || "1.0.0";  // Default version if not present
  }

  /** Returns the title value from the manifest. */
  GetTitle(): string {
    return this.manifest["title"] || "No Title";
  }

  /** Returns the subtitle value from the manifest. */
  GetSubtitle(): string {
    return this.manifest["subtitle"] || "";
  }

  /** Returns the named manifest value or an empty string if the entry does not exist. */
  GetValue(key: string): string {
    return this.manifest[key] || "";
  }
}