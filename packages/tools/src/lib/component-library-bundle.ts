import AdmZip from 'adm-zip';
import { createHash } from 'crypto';
import type { AssetBundleConfig } from './app-config-compiler.js';

/** Builds the delivery ZIP and enriches the existing descriptor with its transport. */
export function createComponentLibraryBundle(bundle: AssetBundleConfig, files: Map<string, Buffer>, urlRoot: string): Map<string, Buffer> {
  const libraryName = 'HsAssets' + createHash('sha256').update(bundle.bundleId).digest('hex').slice(0, 16);
  const zip = new AdmZip();
  for (const asset of bundle.assets) {
    if (!asset.fileName || asset.fileName.includes('\\') || asset.fileName.includes(':') || asset.fileName.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Invalid component-library asset path');
    if (['manifest', 'hosanna-assets.json'].includes(asset.fileName) || asset.fileName.startsWith('components/')) throw new Error('Reserved component-library asset path');
    const bytes = files.get(asset.fileName);
    if (!bytes) throw new Error(`Missing component-library asset ${asset.fileName}`);
    asset.size = bytes.length;
    asset.crc32 = checksum(bytes);
    zip.addFile(asset.fileName, bytes);
  }
  zip.addFile('manifest', Buffer.from(`title=Hosanna Asset Bundle\nmajor_version=1\nminor_version=0\nbuild_version=0\nsg_component_libs_provided=${libraryName}\nhidden=1\n`));
  zip.addFile('hosanna-assets.json', Buffer.from(JSON.stringify({ schemaVersion: 1, version: bundle.version, assets: bundle.assets.map(({ fileName, size, crc32 }) => ({ fileName, size, crc32 })) })));
  zip.addFile('components/ExtractAssets.xml', Buffer.from('<component name="ExtractAssets" extends="Task"><interface><field id="request" type="assocarray"/><field id="result" type="assocarray" alwaysNotify="true"/></interface><script type="text/brightscript" uri="libpkg:/components/ExtractAssets.brs"/></component>'));
  zip.addFile('components/ExtractAssets.brs', Buffer.from(EXTRACTION_TASK));
  for (const entry of zip.getEntries()) entry.header.time = new Date('2000-01-01T00:00:00Z');
  bundle.compLib = { uri: `${urlRoot}/library.zip`, libraryName };
  return new Map([['library.zip', zip.toBuffer()]]);
}

function checksum(bytes: Buffer): number {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  }
  // Signed 32-bit JSON stays exact in BrightScript and matches GetCRC32().
  return value ^ 0xffffffff;
}

const EXTRACTION_TASK = `sub init()
  m.top.functionName = "extractAssets"
end sub

function safeRelative(value as string) as boolean
  if value = "" or instr(1, value, ":") > 0 or instr(1, value, chr(92)) > 0 then return false
  for each part in value.split("/")
    if part = "" or part = "." or part = ".." then return false
  end for
  return true
end function

sub extractAssets()
  partials = []
  errorMessage = ""
  fs = CreateObject("roFileSystem")
  try
    request = m.top.request
    descriptor = ParseJson(ReadAsciiFile("libpkg:/hosanna-assets.json"))
    if descriptor = invalid or request = invalid then throw "Missing extraction descriptor or request"
    if descriptor.schemaVersion <> 1 or descriptor.version <> request.version then throw "ComponentLibrary version mismatch"
    for each file in request.files
      if not safeRelative(file.source) then throw "Invalid component-library source"
      schemeEnd = instr(1, file.destination, ":/")
      if schemeEnd = 0 then throw "Invalid extraction destination"
      scheme = left(file.destination, schemeEnd - 1)
      if scheme <> "cachefs" and scheme <> "tmp" then throw "Invalid extraction volume"
      relative = mid(file.destination, schemeEnd + 2)
      if not safeRelative(relative) then throw "Invalid extraction destination"
      found = false
      for each entry in descriptor.assets
        if entry.fileName = file.source and entry.size = file.size and entry.crc32 = file.crc32
          found = true
          exit for
        end if
      end for
      if not found then throw "Asset does not match component-library descriptor"
      bytes = CreateObject("roByteArray")
      if not bytes.ReadFile("libpkg:/" + file.source) then throw "ComponentLibrary read failed: " + file.source
      if bytes.count() <> file.size or bytes.GetCRC32() <> file.crc32 then throw "ComponentLibrary integrity failed: " + file.source
      segments = relative.split("/")
      directory = scheme + ":"
      for i = 0 to segments.count() - 2
        directory += "/" + segments[i]
        fs.CreateDirectory(directory)
      end for
      partial = file.destination + ".partial"
      partials.push(partial)
      if not bytes.WriteFile(partial) then throw "ComponentLibrary write failed: " + file.destination
    end for
    for each file in request.files
      if fs.Exists(file.destination) then fs.Delete(file.destination)
      if not fs.Rename(file.destination + ".partial", file.destination) then throw "ComponentLibrary rename failed: " + file.destination
    end for
  catch error
    errorMessage = error.message
  end try
  if errorMessage <> ""
    for each partial in partials
      fs.Delete(partial)
    end for
  end if
  m.top.result = { success: errorMessage = "", error: errorMessage }
end sub
`;
