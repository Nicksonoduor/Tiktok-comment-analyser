import { auth } from '../firebase';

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
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, {
    credentials: 'include',
    ...init,
    headers,
  });
}

export async function parseApiResponse(resp: Response): Promise<{
  data: Record<string, unknown>;
  rawText: string;
  contentType: string;
  parseFailed: boolean;
  isCookieCheckRedirect: boolean;
  isHtmlResponse: boolean;
}> {
  const rawText = await resp.text();
  const contentType = resp.headers.get('content-type') || '';
  const isCookieCheckRedirect =
    resp.url.includes('__cookie_check') ||
    rawText.includes('<title>Cookie check</title>');
  const isHtmlResponse =
    isCookieCheckRedirect ||
    rawText.trim().startsWith('<') ||
    contentType.includes('text/html');

  let data: Record<string, unknown> = {};
  let parseFailed = false;
  try {
    data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    parseFailed = true;
    data = {};
  }

  return {
    data,
    rawText,
    contentType,
    parseFailed,
    isCookieCheckRedirect,
    isHtmlResponse,
  };
}
