// A healthy slow transfer may take longer than the foreground watchdog.
// Measure silence between chunks separately from a bounded overall lifetime.
export async function transfer(
  url: string,
  signal: AbortSignal,
  high: boolean,
  idleMs: number,
  fetcher: typeof fetch = fetch,
  reload = false,
) {
  const network = (
    globalThis.navigator as
      | (Navigator & { connection?: { effectiveType?: string; rtt?: number } })
      | undefined
  )?.connection;
  const grace = Math.min(
    idleMs * 3,
    Math.max(
      idleMs,
      (network?.rtt ?? 0) * 10,
      network?.effectiveType?.includes('2g') ? idleMs * 2 : 0,
    ),
  );
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    const controller = new AbortController();
    const stop = () => controller.abort();
    signal.addEventListener('abort', stop, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = performance.now() + Math.min(120000, grace * 12);
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(stop, Math.min(grace, deadline - performance.now()));
    };
    let retry = true;
    try {
      refresh();
      const response = await fetcher(url, {
        signal: controller.signal,
        priority: high ? 'high' : 'low',
        cache: attempt || reload ? 'reload' : 'default',
      });
      if (!response.ok) {
        retry =
          response.status === 408 ||
          response.status === 429 ||
          response.status >= 500;
        void response.body?.cancel().catch(() => {});
        throw Error('Missing startup section (' + response.status + ')');
      }
      if (!response.body) return await response.arrayBuffer();
      const reader = response.body.getReader();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      refresh();
      while (true) {
        const { done, value } = await reader.read();
        controller.signal.throwIfAborted();
        if (done) break;
        if (value.byteLength) {
          chunks.push(value as Uint8Array<ArrayBuffer>);
          refresh();
        }
      }
      return await new Blob(chunks).arrayBuffer();
    } catch (error) {
      signal.throwIfAborted();
      if (!retry || attempt) throw error;
      performance.mark(
        'atlas.transfer-retry.' + url.slice(url.lastIndexOf('/') + 1),
      );
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      };
      timer = setTimeout(done, 180);
      signal.addEventListener('abort', done, { once: true });
    });
  }
}
