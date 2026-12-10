// src/hosanna-bridge-targets/web/sg/managers/detect-dash.ts

export enum DashEncryptionKind {
  CLEAR = 'CLEAR',
  CENC = 'CENC',                 // DASH + Common Encryption indicated in MPD
  ENCRYPTED_UNKNOWN = 'ENCRYPTED_UNKNOWN',
  UNDETERMINED = 'UNDETERMINED',
}

type DrmSystem = 'widevine' | 'playready' | 'fairplay';

export type DashDetectResult = {
  kind: DashEncryptionKind;
  drmSystems: DrmSystem[];       // from ContentProtection(s)
  reasons: string[];             // human-friendly hints
  inspected: string[];           // fetched URLs (MPD, maybe keyids)
  hasCencPssh: boolean;          // MPD had cenc:pssh
  hasDefaultKid: boolean;        // MPD had cenc:default_KID
};

const WIDEVINE_SCHEMES = [
  'urn:uuid:edef8ba9-79d6-4ace-a3c8-27dcd51d21ed', // Widevine UUID
  'com.widevine.alpha',
];

const PLAYREADY_SCHEMES = [
  'urn:uuid:9a04f079-9840-4286-ab92-e65be0885f95', // PlayReady UUID
  'com.microsoft.playready',
];

const FAIRPLAY_SCHEMES = [
  'urn:uuid:94ce86fb-07ff-4f43-adb8-93d2fa968ca2', // FairPlay UUID (for CMAF/CENC signaled in MPD)
  'com.apple.fps', 'com.apple.fps.1_0',
];

export async function detectDashProtection(
  manifestUrl: string,
  opts?: { reqInit?: RequestInit }
): Promise<DashDetectResult> {
  const inspected: string[] = [];
  const reasons: string[] = [];
  const drmSet = new Set<DrmSystem>();
  let hasCencPssh = false;
  let hasDefaultKid = false;

  function pushReason(s: string) {
    if (!reasons.includes(s)) reasons.push(s);
  }

  async function fetchText(url: string): Promise<string> {
    const res = await fetch(url, opts?.reqInit);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    inspected.push(url);
    return res.text();
  }

  // ---- fetch MPD ----
  let mpd = '';
  try {
    mpd = await fetchText(manifestUrl);
  } catch (e) {
    pushReason(`Manifest fetch failed: ${(e as Error)?.message}`);
    return ret(DashEncryptionKind.UNDETERMINED);
  }

  // ---- parse ContentProtection quickly (regex / string search) ----
  // We look for <ContentProtection ... schemeIdUri="..."> and cenc:pssh, default_KID
  const cpRegex = /<ContentProtection\b[^>]*?>[\s\S]*?<\/ContentProtection>|<ContentProtection\b[^/>]*\/>/gi;
  const cps = mpd.match(cpRegex) ?? [];

  for (const raw of cps) {
    const schemeIdUri = attr(raw, 'schemeIdUri')?.toLowerCase() || '';
    const valueAttr   = attr(raw, 'value')?.toLowerCase() || '';
    const systemStr   = `${schemeIdUri}|${valueAttr}`;

    if (containsAny(systemStr, WIDEVINE_SCHEMES))    drmSet.add('widevine');
    if (containsAny(systemStr, PLAYREADY_SCHEMES))   drmSet.add('playready');
    if (containsAny(systemStr, FAIRPLAY_SCHEMES))    drmSet.add('fairplay');

    if (/cenc:pssh/i.test(raw))        { hasCencPssh = true; }
    if (/default_KID/i.test(raw))      { hasDefaultKid = true; }
  }

  if (drmSet.size > 0) pushReason(`Found ContentProtection for: ${Array.from(drmSet).join(', ')}`);
  if (hasCencPssh)     pushReason('MPD contains cenc:pssh');
  if (hasDefaultKid)   pushReason('MPD contains cenc:default_KID');

  // If ANY ContentProtection or cenc:* present → consider encrypted CENC
  if (drmSet.size > 0 || hasCencPssh || hasDefaultKid) {
    return ret(DashEncryptionKind.CENC);
  }

  // Otherwise, check for explicit "clear" hint: no ContentProtection blocks
  // DASH clear streams often omit CP entirely.
  if (cps.length === 0) {
    pushReason('No ContentProtection elements detected');
    return ret(DashEncryptionKind.CLEAR);
  }

  // Fallback
  return ret(DashEncryptionKind.ENCRYPTED_UNKNOWN);

  // --- helpers ---
  function ret(kind: DashEncryptionKind): DashDetectResult {
    return {
      kind,
      drmSystems: Array.from(drmSet),
      reasons,
      inspected,
      hasCencPssh,
      hasDefaultKid,
    };
  }
}

function attr(xmlChunk: string, name: string): string | undefined {
  const re = new RegExp(`${name}\\s*=\\s*"(.*?)"`, 'i');
  const m = xmlChunk.match(re);
  return m?.[1];
}

function containsAny(hay: string, needles: string[]) {
  return needles.some(n => hay.includes(n.toLowerCase()));
}