/** Desktop (Tauri) integration. Every function is a no-op in the browser (`ace ui`). */

export const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface EngineInfo {
  port: number;
  token: string;
}

export async function engineInfo(): Promise<EngineInfo> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<EngineInfo>('engine_info');
}

export async function pickFolder(): Promise<string | null> {
  if (!isDesktop) return null;
  const { open } = await import('@tauri-apps/plugin-dialog');
  const result = await open({
    directory: true,
    multiple: false,
    title: 'Choose your project folder',
  });
  return typeof result === 'string' ? result : null;
}

/** Calls `cb` with folder paths dropped onto the window. Returns an unsubscribe function. */
export async function onFolderDrop(cb: (paths: string[]) => void): Promise<() => void> {
  if (!isDesktop) return () => {};
  const { getCurrentWebview } = await import('@tauri-apps/api/webview');
  return getCurrentWebview().onDragDropEvent((event) => {
    if (event.payload.type === 'drop') cb(event.payload.paths);
  });
}
