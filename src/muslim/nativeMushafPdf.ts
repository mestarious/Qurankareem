import { registerPlugin } from '@capacitor/core';

type Session = { session: string };
const plugin = registerPlugin<{
  begin(opts: { key: string; size: number }): Promise<Session & { cached: boolean }>;
  append(opts: Session & { data: string }): Promise<void>;
  open(opts: Session): Promise<{ pages: number }>;
  render(opts: Session & { page: number; width: number; lines: number }): Promise<{ image: string }>;
  close(opts: Session): Promise<void>;
}>('MushafPdf');

export async function openNativeMushaf(blob: Blob, stopped: () => boolean, lines = 0) {
  // Key the native cache by size + head + tail instead of hashing all ~6 MB on
  // every open; a different PDF of the same size differs in these bytes.
  const edge = 64 * 1024;
  const sample = await new Blob([String(blob.size), blob.slice(0, edge), blob.slice(-edge)]).arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', sample));
  if (stopped()) throw new Error('Reader closed');
  const key = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  const handle = await plugin.begin({ key, size: blob.size });
  try {
    // Transfer only the first time this exact PDF is opened on Android.
    for (let pos = 0; !handle.cached && pos < blob.size; pos += 512 * 1024) {
      if (stopped()) throw new Error('Reader closed');
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob.slice(pos, pos + 512 * 1024));
      });
      await plugin.append({ ...handle, data });
    }
    if (stopped()) throw new Error('Reader closed');
    const { pages } = await plugin.open(handle);
    const pending = new Map<string, Promise<string>>();
    return {
      numPages: pages,
      render: (page: number, width: number): Promise<string> => {
        const renderKey = page + ':' + width;
        const existing = pending.get(renderKey);
        if (existing) return existing;
        const task = plugin.render({ ...handle, page, width, lines }).then(result => result.image)
          .finally(() => pending.delete(renderKey));
        pending.set(renderKey, task);
        return task;
      },
      close: () => plugin.close(handle),
    };
  } catch (error) {
    await plugin.close(handle);
    throw error;
  }
}
