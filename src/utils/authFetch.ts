import { auth } from '../firebase';

export type ApiFailureKind =
  | 'ok'
  | 'cookie_redirect'
  | 'proxy_html'
  | 'auth_error'
  | 'upstream_busy'
  | 'bad_json'
  | 'server_error';

export async function authFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const user = auth.currentUser;
  const headers = new Headers(init.headers);
  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, {
    credentials: 'include',
    cache: 'no-store',
    redirect: 'follow',
    ...init,
    headers,
  });
}

function extractHtmlTitle(rawText: string): string | undefined {
  const match = rawText.match(/<title[^>]*>([\s\S]{1,120}?)<\/title>/i);
  if (!match) return undefined;
  const cleaned = match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return cleaned || undefined;
}

export async function parseApiResponse(resp: Response): Promise<{
  data: Record<string, unknown>;
  rawText: string;
  contentType: string;
  parseFailed: boolean;
  isCookieCheckRedirect: boolean;
  isHtmlResponse: boolean;
  htmlTitle?: string;
  failureKind: ApiFailureKind;
}> {
  const rawText = await resp.text();
  const contentType = resp.headers.get('content-type') || '';
  const trimmed = rawText.trim();
  const htmlTitle = extractHtmlTitle(rawText);

  const isCookieCheckRedirect =
    resp.url.includes('__cookie_check') ||
    /cookie check/i.test(htmlTitle || '') ||
    rawText.includes('__cookie_check');

  const isHtmlResponse =
    isCookieCheckRedirect ||
    trimmed.startsWith('<') ||
    contentType.toLowerCase().includes('text/html');

  let data: Record<string, unknown> = {};
  let parseFailed = false;
  if (!isHtmlResponse) {
    try {
      data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      parseFailed = true;
      data = {};
    }
  } else {
    parseFailed = true;
  }

  let failureKind: ApiFailureKind = 'ok';
  if (isCookieCheckRedirect) {
    failureKind = 'cookie_redirect';
  } else if (isHtmlResponse) {
    failureKind = 'proxy_html';
  } else if (resp.status === 401 || resp.status === 403) {
    failureKind = 'auth_error';
  } else if (resp.status === 429 || resp.status === 503 || resp.status === 504) {
    failureKind = 'upstream_busy';
  } else if (parseFailed) {
    failureKind = 'bad_json';
  } else if (!resp.ok) {
    failureKind = 'server_error';
  }

  return {
    data,
    rawText,
    contentType,
    parseFailed,
    isCookieCheckRedirect,
    isHtmlResponse,
    htmlTitle,
    failureKind,
  };
}

export function buildProxyHtmlMessage(params: {
  isCookieCheckRedirect: boolean;
  status: number;
  htmlTitle?: string;
  supportsLocalFallback?: boolean;
}): string {
  const clue = params.htmlTitle ? ` ("${params.htmlTitle}")` : '';
  if (params.supportsLocalFallback) {
    if (params.isCookieCheckRedirect) {
      return `Preview iframe session cookie check${clue} intercepted this API call. Run the Local Kenyan Engine right here (zero credits used) or open in a full browser tab.`;
    }
    return `The preview host proxy returned an HTML page${clue} instead of JSON (HTTP ${params.status}). Run the Local Kenyan Engine right here (zero credits used), retry Cloud AI, or open in a full browser tab.`;
  }
  if (params.isCookieCheckRedirect) {
    return `Preview iframe session cookie check${clue} intercepted this API call. Refresh the page or open in a full browser tab so requests reach the server.`;
  }
  return `The preview host proxy returned an HTML page${clue} instead of JSON (HTTP ${params.status}). Refresh the page or open in a full browser tab so requests reach the server.`;
}

import type { AnalysisEngineSource } from '../types';

export function formatEngineLabel(engine?: AnalysisEngineSource): string {
  switch (engine) {
    case 'cloud_groq':
      return 'Cloud AI · Groq';
    case 'cloud_cerebras':
      return 'Cloud AI · Cerebras';
    case 'cloud_openrouter':
      return 'Cloud AI · OpenRouter';
    case 'cloud_gemini':
      return 'Cloud AI · Gemini';
    case 'local_fallback':
      return 'Local Browser Engine';
    default:
      return 'Cloud AI';
  }
}

export interface ApiHealthStatus {
  reachable: boolean;
  groqConfigured: boolean;
  openrouterConfigured: boolean;
  cerebrasConfigured: boolean;
  geminiConfigured: boolean;
  configuredProviders: string[];
  primaryProvider: 'groq' | 'cerebras' | 'openrouter' | 'gemini' | 'none';
  proxyBlocked: boolean;
  htmlTitle?: string;
}

export async function checkApiHealth(): Promise<ApiHealthStatus> {
  try {
    const resp = await authFetch('/api/health', { method: 'GET' });
    const parsed = await parseApiResponse(resp);
    if (parsed.isHtmlResponse || parsed.isCookieCheckRedirect) {
      return {
        reachable: false,
        groqConfigured: false,
        openrouterConfigured: false,
        cerebrasConfigured: false,
        geminiConfigured: false,
        configuredProviders: [],
        primaryProvider: 'none',
        proxyBlocked: true,
        htmlTitle: parsed.htmlTitle,
      };
    }
    if (!resp.ok || parsed.parseFailed) {
      return {
        reachable: false,
        groqConfigured: false,
        openrouterConfigured: false,
        cerebrasConfigured: false,
        geminiConfigured: false,
        configuredProviders: [],
        primaryProvider: 'none',
        proxyBlocked: false,
      };
    }
    const primary = parsed.data.primaryProvider;
    const validPrimary =
      primary === 'groq' ||
      primary === 'cerebras' ||
      primary === 'openrouter' ||
      primary === 'gemini'
        ? primary
        : 'none';
    return {
      reachable: Boolean(parsed.data.ok),
      groqConfigured: Boolean(parsed.data.groqConfigured),
      openrouterConfigured: Boolean(parsed.data.openrouterConfigured),
      cerebrasConfigured: Boolean(parsed.data.cerebrasConfigured),
      geminiConfigured: Boolean(parsed.data.geminiConfigured),
      configuredProviders: Array.isArray(parsed.data.configuredProviders)
        ? parsed.data.configuredProviders.map(String)
        : [],
      primaryProvider: validPrimary,
      proxyBlocked: false,
    };
  } catch {
    return {
      reachable: false,
      groqConfigured: false,
      openrouterConfigured: false,
      cerebrasConfigured: false,
      geminiConfigured: false,
      configuredProviders: [],
      primaryProvider: 'none',
      proxyBlocked: false,
    };
  }
}
