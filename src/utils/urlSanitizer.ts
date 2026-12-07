export type DetectedPlatform = 'tiktok' | 'youtube' | 'unknown';

export interface SanitizedVideoInput {
  platform: DetectedPlatform;
  cleanedInput: string;
  sanitizedUrl: string | null;
  videoId: string | null;
  strippedParams: string[];
  isShortLink: boolean;
}

const YOUTUBE_TRACKING_PARAMS = new Set([
  'si',
  'pp',
  'feature',
  'ab_channel',
  'fbclid',
  'gclid',
  'igsh',
  'igshid',
  'ref',
  'mc_cid',
  'mc_eid',
]);

const TIKTOK_TRACKING_PARAMS = new Set([
  'is_from_webapp',
  'sender_device',
  'sender_web_id',
  '_r',
  '_t',
  'checksum',
  'sec_uid',
  'sec_user_id',
  'share_app_id',
  'share_author_id',
  'share_link_id',
  'social_sharing',
  'tt_from',
  'u_code',
  'ug_btm',
  'user_id',
  'fbclid',
  'gclid',
  'igsh',
]);

export function extractFirstHttpUrl(rawText: string): string {
  const trimmed = rawText.trim();
  const match = trimmed.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
  if (match) {
    return match[0].replace(/[),.;!?]+$/, '');
  }
  return trimmed;
}

export function extractYouTubeVideoIdFromParsedUrl(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    if (seg && /^[A-Za-z0-9_-]{11}$/.test(seg)) {
      return seg;
    }
  }

  const vParam = parsed.searchParams.get('v');
  if (vParam && /^[A-Za-z0-9_-]{11}$/.test(vParam)) {
    return vParam;
  }

  const pathMatch = parsed.pathname.match(
    /^\/(?:shorts|live|embed|v|e)\/([A-Za-z0-9_-]{11})(?:\/|$)/i
  );
  if (pathMatch) {
    return pathMatch[1];
  }

  return null;
}

export function inspectAndSanitizeVideoInput(
  rawInput: string,
  hint: 'auto' | 'tiktok' | 'youtube' = 'auto'
): SanitizedVideoInput {
  const candidate = extractFirstHttpUrl(rawInput);
  if (!candidate) {
    return {
      platform: 'unknown',
      cleanedInput: '',
      sanitizedUrl: null,
      videoId: null,
      strippedParams: [],
      isShortLink: false,
    };
  }

  if (/^\d{8,25}$/.test(candidate)) {
    return {
      platform: hint === 'youtube' ? 'unknown' : 'tiktok',
      cleanedInput: candidate,
      sanitizedUrl: `https://www.tiktok.com/@tiktok/video/${candidate}`,
      videoId: candidate,
      strippedParams: [],
      isShortLink: false,
    };
  }

  if (/^[A-Za-z0-9_-]{11}$/.test(candidate)) {
    return {
      platform: hint === 'tiktok' ? 'unknown' : 'youtube',
      cleanedInput: candidate,
      sanitizedUrl: `https://www.youtube.com/watch?v=${candidate}`,
      videoId: candidate,
      strippedParams: [],
      isShortLink: false,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(
      /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`
    );
  } catch {
    return {
      platform: 'unknown',
      cleanedInput: candidate,
      sanitizedUrl: null,
      videoId: null,
      strippedParams: [],
      isShortLink: false,
    };
  }

  const host = parsed.hostname.toLowerCase();
  const isYouTube =
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube.com');

  const isTikTok =
    host === 'tiktok.com' ||
    host.endsWith('.tiktok.com') ||
    host.endsWith('.tiktokv.com');

  if (isYouTube && hint !== 'tiktok') {
    const strippedParams: string[] = [];

    // Handle attribution_link wrappers cleanly before stripping tracking params
    if (parsed.pathname.includes('/attribution_link')) {
      const innerU = parsed.searchParams.get('u');
      if (innerU) {
        try {
          const decoded = new URL(innerU, 'https://www.youtube.com');
          for (const key of Array.from(parsed.searchParams.keys())) {
            if (
              YOUTUBE_TRACKING_PARAMS.has(key.toLowerCase()) ||
              key.toLowerCase().startsWith('utm_')
            ) {
              strippedParams.push(key);
            }
          }
          parsed = decoded;
        } catch {
          // Keep original parsed
        }
      }
    }

    for (const key of Array.from(parsed.searchParams.keys())) {
      const lower = key.toLowerCase();
      if (YOUTUBE_TRACKING_PARAMS.has(lower) || lower.startsWith('utm_')) {
        strippedParams.push(key);
        parsed.searchParams.delete(key);
      }
    }

    const videoId = extractYouTubeVideoIdFromParsedUrl(parsed);
    const canonical = videoId
      ? `https://www.youtube.com/watch?v=${videoId}`
      : parsed.toString();

    const uniqueStripped = Array.from(new Set(strippedParams));
    return {
      platform: 'youtube',
      cleanedInput: canonical,
      sanitizedUrl: canonical,
      videoId,
      strippedParams: uniqueStripped,
      isShortLink: host === 'youtu.be' || parsed.pathname.startsWith('/shorts/'),
    };
  }

  if (isTikTok && hint !== 'youtube') {
    const strippedParams: string[] = [];
    for (const key of Array.from(parsed.searchParams.keys())) {
      const lower = key.toLowerCase();
      if (TIKTOK_TRACKING_PARAMS.has(lower) || lower.startsWith('utm_')) {
        strippedParams.push(key);
        parsed.searchParams.delete(key);
      }
    }

    const directMatch = parsed.pathname.match(/\/(?:video|photo|v)\/(\d{10,25})/i);
    const queryMatch =
      parsed.searchParams.get('item_id') ||
      parsed.searchParams.get('share_item_id');
    const videoId =
      directMatch?.[1] ||
      (queryMatch && /^\d{10,25}$/.test(queryMatch) ? queryMatch : null);

    const isShortLink =
      host === 'vm.tiktok.com' ||
      host === 'vt.tiktok.com' ||
      host === 'share.tiktok.com' ||
      host.endsWith('.tiktokv.com') ||
      /\/t\/[A-Za-z0-9]+/i.test(parsed.pathname);

    const cleanedUrl = parsed.toString();
    return {
      platform: 'tiktok',
      cleanedInput: cleanedUrl,
      sanitizedUrl: cleanedUrl,
      videoId,
      strippedParams: Array.from(new Set(strippedParams)),
      isShortLink,
    };
  }

  return {
    platform: 'unknown',
    cleanedInput: candidate,
    sanitizedUrl: null,
    videoId: null,
    strippedParams: [],
    isShortLink: false,
  };
}
