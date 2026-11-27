const configuredApiBase = import.meta.env?.VITE_API_BASE_URL;
export const API_BASE = configuredApiBase || `${window.location.protocol}//${window.location.hostname}:5000/api/v1`;

export async function apiRequest(path, { body, token, ...options } = {}) {
  const headers = new Headers(options.headers || {});
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      method: options.method || (body === undefined ? 'GET' : 'POST'),
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(`Cannot reach Fanora API at ${API_BASE}. Start the backend and make sure MongoDB is connected.`);
  }

  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success === false) {
    const message = result.message || `Request failed (${response.status})`;
    const details = Array.isArray(result.errors) ? result.errors.map((item) => item.message || item).join(' ') : '';
    throw new Error(details ? `${message}: ${details}` : message);
  }

  return result.data;
}
