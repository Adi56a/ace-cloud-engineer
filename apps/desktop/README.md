# ACE Desktop

Tauri 2 shell around the shared UI (`packages/ui`). The ACE engine runs as a sidecar (`ace serve --desktop`), and the UI talks to it over `127.0.0.1` with a one-time token.

## Build locally

Requirements: Node 22+, pnpm, [Bun](https://bun.sh), [Rust](https://rustup.rs) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS (on Windows: Microsoft C++ Build Tools and WebView2).

```sh
pnpm install
pnpm build                              # builds engine, CLI and UI
pnpm --filter @ace/desktop bundle       # compiles the sidecar and builds installers
```

Installers are written to `src-tauri/target/release/bundle/`. CI builds them for Windows, macOS and Linux (`.github/workflows/desktop.yml`).
