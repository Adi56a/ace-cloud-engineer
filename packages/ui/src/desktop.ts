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

/** Shows a system notification (desktop app only; asks for permission the first time). */
export async function notifySystem(title: string, body: string): Promise<void> {
  if (!isDesktop) return;
  const n = await import('@tauri-apps/plugin-notification');
  const allowed = (await n.isPermissionGranted()) || (await n.requestPermission()) === 'granted';
  if (allowed) n.sendNotification({ title, body });
}

export interface AppUpdate {
  version: string;
  install(): Promise<void>;
}

/** Asks GitHub Releases for a newer version. Updates are signed; Tauri refuses any other file. */
export async function findUpdate(): Promise<AppUpdate | null> {
  if (!isDesktop) return null;
  const { check } = await import('@tauri-apps/plugin-updater');
  const update = await check();
  if (!update) return null;
  return {
    version: update.version,
    async install() {
      await update.download();
      // Windows cannot replace the engine while it runs.
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('stop_engine');
      await update.install();
      const { relaunch } = await import('@tauri-apps/plugin-process');
      await relaunch();
    },
  };
}
