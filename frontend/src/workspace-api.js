export async function workspaceFetch(path, options) {
  const response = await fetch(path, options);
  if (!path.includes('/auth/')) {
    if (response.status === 401) {
      window.dispatchEvent(new CustomEvent('workspace-session-ended', { detail: 'Sign in to continue.' }));
    } else if (response.status === 403) {
      const data = await response.clone().json().catch(() => null);
      if (data?.detail === 'Your account does not have access to this workspace.') {
        window.dispatchEvent(new CustomEvent('workspace-session-ended', { detail: data.detail }));
      }
    }
  }
  return response;
}

export async function workspaceJson(path, { method = 'GET', data, signal } = {}) {
  const response = await workspaceFetch(`/api/v1${path}`, {
    method,
    signal,
    headers: data ? { 'Content-Type': 'application/json' } : undefined,
    body: data ? JSON.stringify(data) : undefined,
  });
  if (response.status === 204) return null;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(typeof body?.detail === 'string' ? body.detail : 'The workspace request failed.');
    error.status = response.status;
    const retryAfter = response.headers.get('retry-after');
    if (response.status === 429 && /^[0-9]{1,5}$/.test(retryAfter || '')) {
      const seconds = Number(retryAfter);
      if (seconds > 0 && seconds <= 86400) error.retryAfterSeconds = seconds;
    }
    throw error;
  }
  if (body === null) throw new Error('The workspace returned an invalid response.');
  return body;
}
