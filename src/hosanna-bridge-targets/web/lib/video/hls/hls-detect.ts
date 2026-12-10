
export enum HlsEncryptionKind {
  CLEAR = 'CLEAR',
  AES_128 = 'AES_128',
  SAMPLE_AES_TS = 'SAMPLE_AES_TS',
  CMAF_CENC = 'CMAF_CENC',
  ENCRYPTED_UNKNOWN = 'ENCRYPTED_UNKNOWN',
  UNDETERMINED = 'UNDETERMINED',
}

type DetectResult = {
  kind: HlsEncryptionKind;
  drmSystems: ('widevine' | 'fairplay' | 'playready')[];
  reasons: string[];
  inspected: string[];
  segmentProbe?: 'fmp4' | 'ts' | 'unknown';
  manifestHadCmafHints?: boolean;
};

const WIDEVINE_UUID = 'edef8ba9-79d6-4ace-a3c8-27dcd51d21ed';
const PLAYREADY_UUID = '9a04f079-9840-4286-ab92-e65be0885f95';
const FAIRPLAY_UUID = '94ce86fb-07ff-4f43-adb8-93d2fa968ca2';

export async function detectHlsEncryption(
  masterUrl: string,
  opts?: {
    maxVariants?: number;
    reqInit?: RequestInit;
    rangeBytes?: number;
    preferInitMap?: boolean;
    maxReasons?: number;
  }
): Promise<DetectResult> {
  const maxVariants = opts?.maxVariants ?? 3;
  const reqInit = opts?.reqInit;
  const rangeBytes = Math.max(512, Math.min(16384, opts?.rangeBytes ?? 2048));
  const preferInitMap = opts?.preferInitMap ?? true;
  const maxReasons = opts?.maxReasons ?? 100;

  const inspected: string[] = [];
  const reasonSet = new Set<string>();
  const pushReason = (s: string) => { if (!reasonSet.has(s) && reasonSet.size < maxReasons) reasonSet.add(s); };

  const drmSystems = new Set<DetectResult['drmSystems'][number]>();
  const abs = (base: string, rel: string) => new URL(rel, base).toString();

  async function fetchText(url: string): Promise<string> {
    const res = await fetch(url, reqInit);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    inspected.push(url);
    return res.text();
  }

  async function fetchBytesHead(url: string): Promise<Uint8Array> {
    const init: RequestInit = {
      ...reqInit,
      headers: { ...(reqInit?.headers || {}), Range: `bytes=0-${rangeBytes - 1}` },
    };
    const res = await fetch(url, init);
    if (!(res.ok || res.status === 206)) throw new Error(`HTTP ${res.status} for ${url}`);
    inspected.push(url);
    return new Uint8Array(await res.arrayBuffer());
  }

  function parseAttrList(line: string): Record<string, string> {
    const out: Record<string, string> = {};
    const s = line.substring(line.indexOf(':') + 1);
    const re = /([A-Z0-9-]+)=("([^"]*)"|[^,]*)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      const k = m[1].toUpperCase();
      const v = (m[3] ?? m[2]).replace(/^"|"$/g, '');
      out[k] = v;
    }
    return out;
  }

  function parseDrmHints(m3u: string) {
    const lines = m3u.split(/\r?\n/);
    const seen = new Set<string>();
    for (const ln of lines) {
      if (!/^#EXT-X-(SESSION-)?KEY:/i.test(ln)) continue;
      const a = parseAttrList(ln);
      const method = (a['METHOD'] || '').toUpperCase();
      const kf = (a['KEYFORMAT'] || '').toLowerCase();
      const sig = `${method}|${kf}`;
      if (seen.has(sig)) continue;
      seen.add(sig);

      if (kf.includes('com.apple.streamingkeydelivery') || kf.includes(FAIRPLAY_UUID)) drmSystems.add('fairplay');
      if (kf.includes('com.microsoft.playready') || kf.includes(PLAYREADY_UUID)) drmSystems.add('playready');
      if (kf.includes('com.widevine.alpha') || kf.includes(WIDEVINE_UUID)) drmSystems.add('widevine');

      if (method) pushReason(`Found METHOD=${method}`);
    }
  }

  function listVariants(master: string): string[] {
    const out: string[] = [];
    const re = /^(#EXT-X-STREAM-INF:[^\n]*\n)([^\n#]+)$/img;
    for (const m of master.matchAll(re)) {
      const uri = m[2].trim();
      if (/#EXT-X-I-FRAME-STREAM-INF:/i.test(m[1])) continue;
      if (uri) out.push(uri);
    }
    return out;
  }

  function extractInitMapUri(m3u: string): string | undefined {
    const m = m3u.match(/#EXT-X-MAP:.*URI="([^"]+)"/i);
    return m?.[1];
  }

  function firstFullSegmentUri(m3u: string): string | undefined {
    const lines = m3u.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    for (const ln of lines) {
      if (ln.startsWith('#')) continue;
      return ln;
    }
    return undefined;
  }

  // sniffers
  function sniffFmp4(u8: Uint8Array): boolean {
    if (u8.length < 12) return false;
    const size = (u8[0] << 24) | (u8[1] << 16) | (u8[2] << 8) | u8[3];
    const type = String.fromCharCode(u8[4], u8[5], u8[6], u8[7]);
    if (type === 'ftyp' && size >= 8) return true;
    const head = toAscii(u8.slice(0, 256));
    return /moof|sidx|moov/.test(head);
  }

  function sniffTs(u8: Uint8Array): boolean {
    const len = u8.length;
    if (len < 188) return false;
    const offs = [0, 188, 376, 564].filter(o => o + 1 < len);
    let hits = 0;
    for (const o of offs) if (u8[o] === 0x47) hits++;
    return hits >= 2;
  }

  function toAscii(u8: Uint8Array): string {
    let out = '';
    const n = Math.min(u8.length, 256);
    for (let i = 0; i < n; i++) {
      const c = u8[i];
      out += (c >= 32 && c < 127) ? String.fromCharCode(c) : '.';
    }
    return out;
  }

  function hasCmafHints(m3u: string): boolean {
    return /#EXT-X-MAP:/i.test(m3u) || /\.(m4s|m4i|cmfv|cmfa)(\?|#|$)/i.test(m3u) || /#EXT-X-PART:/i.test(m3u);
  }

  // 1) Master
  const masterText = await fetchText(masterUrl);
  parseDrmHints(masterText);

  const masterHasSampleAes = /#EXT-X-(SESSION-)?KEY:.*METHOD=SAMPLE-AES/i.test(masterText);
  const masterHasAes128 = /#EXT-X-KEY:.*METHOD=AES-128/i.test(masterText);
  const masterCmafHints = hasCmafHints(masterText);

  // 2) Variants (probe)
  const variants = listVariants(masterText).slice(0, maxVariants).map(u => abs(masterUrl, u));
  let segmentProbe: 'fmp4' | 'ts' | 'unknown' | undefined;
  let sawAnyKeyTagInVariants = false;

  for (const vUrl of variants) {
    try {
      const vTxt = await fetchText(vUrl);
      parseDrmHints(vTxt);

      const hasMap = /#EXT-X-MAP:/i.test(vTxt);
      const hasM4sOrM4i = /\.(m4s|m4i)(\?|#|$)/i.test(vTxt);
      const hasTs = /\.ts(\?|#|$)/i.test(vTxt);
      const hasSampleAes = /#EXT-X-(SESSION-)?KEY:.*METHOD=SAMPLE-AES/i.test(vTxt);
      const hasAes128 = /#EXT-X-KEY:.*METHOD=AES-128/i.test(vTxt);
      const hasAnyKeyTag = /#EXT-X-(SESSION-)?KEY:/i.test(vTxt) || /KEYFORMAT="/i.test(vTxt);
      if (hasAnyKeyTag) sawAnyKeyTagInVariants = true;

      let segUrl: string | undefined;
      if (preferInitMap) {
        const mapUri = extractInitMapUri(vTxt);
        if (mapUri) segUrl = abs(vUrl, mapUri);
      }
      if (!segUrl) {
        const firstSeg = firstFullSegmentUri(vTxt);
        if (firstSeg) segUrl = abs(vUrl, firstSeg);
      }

      if (segUrl) {
        const head = await fetchBytesHead(segUrl);
        if (sniffFmp4(head)) segmentProbe = 'fmp4';
        else if (sniffTs(head)) segmentProbe = 'ts';
        else segmentProbe = 'unknown';
      }

      if (hasAes128) {
        pushReason('Variant shows AES-128');
        return ret(HlsEncryptionKind.AES_128);
      }

      if ((hasSampleAes || masterHasSampleAes) && (segmentProbe === 'ts' || (hasTs && !hasMap && !hasM4sOrM4i))) {
        pushReason('SAMPLE-AES with TS segments');
        return ret(HlsEncryptionKind.SAMPLE_AES_TS);
      }

      const isCmafByProbe = segmentProbe === 'fmp4';
      const isCmafByHints = hasMap || hasM4sOrM4i || masterCmafHints;

      if (isCmafByProbe || isCmafByHints) {
        if (hasAnyKeyTag || masterHasSampleAes || masterHasAes128) {
          pushReason(isCmafByProbe ? 'fMP4 probe + DRM tags' : 'CMAF hints + DRM tags');
          return ret(HlsEncryptionKind.CMAF_CENC);
        }
        pushReason(isCmafByProbe ? 'fMP4 probe without DRM tags' : 'CMAF hints without DRM tags');
        return ret(HlsEncryptionKind.CLEAR);
      }
    } catch (e) {
      pushReason(`Variant fetch failed: ${(e as Error).message}`);
    }
  }

  // 3) Master-only fallback
  if (masterHasAes128) return ret(HlsEncryptionKind.AES_128);
  if (masterHasSampleAes && !masterCmafHints) return ret(HlsEncryptionKind.SAMPLE_AES_TS);
  if (masterCmafHints) {
    if (sawAnyKeyTagInVariants || masterHasSampleAes) return ret(HlsEncryptionKind.CMAF_CENC);
    return ret(HlsEncryptionKind.CLEAR);
  }
  if (/#EXT-X-(SESSION-)?KEY:/i.test(masterText)) return ret(HlsEncryptionKind.ENCRYPTED_UNKNOWN);
  return ret(HlsEncryptionKind.UNDETERMINED);

  function ret(kind: HlsEncryptionKind): DetectResult {
    return {
      kind,
      drmSystems: Array.from(drmSystems),
      reasons: Array.from(reasonSet),
      inspected,
      segmentProbe,
      manifestHadCmafHints: masterCmafHints,
    };
  }
}