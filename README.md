# Skyhook Launcher

Clean, native desktop launcher for **Project Skyhook** (Apex Legends Season 3) built with **Tauri v2 (Rust + React + TypeScript + Tailwind CSS)**.

## Features
- **Full-Bleed Glass Dock Home**: Custom frameless desktop window with full-bleed Skyhook key art, upward-opening Launch Mode switcher (`Host & Client`, `Client Only`, `Firing Range`, `Dedicated Server`), and instant live process tracking.
- **Full-Window Launch Settings**: Display/Video (`Fullscreen` / `Borderless` / `Windowed`, resolution presets, FPS cap, `-novid`, `-high`, `+cl_showfps`, `+cl_showpos`), Direct Map Boot (auto-detects installed level `.rson` maps), Console & Dev flags, Game Directory validator, Appearance accents, and live CLI preview.
- **Dedicated Server Launcher**: Configure and launch `r5apex_ds.exe` with Steam SDR automatic routing, visibility, map/playlist, max players, and ANSI console support.
- **Tools & Diagnostics**: One-click folder shortcuts, built-in `skyhook-sqc` 3-VM script check integration, and latest session log inspector.
- **Native Steam Detection**: Reads local Steam user profile & SteamID64 automatically for quick copying.

## Development & Build

```powershell
npm install
npm run tauri dev      # Run with hot reload
npm run tauri build    # Build native Windows binary & NSIS installer
```
