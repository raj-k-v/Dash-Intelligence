function waitForRetry(delay, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
    const finish = () => { signal?.removeEventListener('abort', abort); resolve(); };
    const timer = setTimeout(finish, delay);
    const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(new DOMException('Aborted', 'AbortError')); };
    signal?.addEventListener('abort', abort, {once:true});
  });
}

// Conversation reads can briefly fail while the local API or database reconnects.
export async function fetchChatJson(url, {signal, fallback = 'Could not load chats.', fetcher = fetch, retries = 2, retryDelay = 1200} = {}) {
  for (let attempt = 0; ; attempt += 1) {
    let response;
    try {
      response = await fetcher(url, {signal});
    } catch (error) {
      if (error.name === 'AbortError' || signal?.aborted) throw error;
      if (error instanceof TypeError && attempt < retries) { await waitForRetry(retryDelay, signal); continue; }
      if (error instanceof TypeError) throw new Error('Cannot reach the backend. Check that it is running and try again.');
      throw error;
    }
    if (response.ok) return response.json();
    if ([502, 503, 504].includes(response.status) && attempt < retries) {
      await waitForRetry(retryDelay, signal);
      continue;
    }
    const data = await response.json().catch(() => null);
    if ([502, 503, 504].includes(response.status)) {
      throw new Error('Chat history is temporarily unavailable. Check the backend and Supabase connection, then retry.');
    }
    throw new Error(typeof data?.detail === 'string' ? data.detail : fallback);
  }
}
