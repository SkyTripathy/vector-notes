<div align="center">

<img src="resources/icon.png" width="112" height="112" alt="Vector Notes Icon" />

# Vector Notes

**A calm, local-first Apple Notes alternative for Windows & Android — crafted for speed, zero data loss, and effortless cloud sync.**

[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%7C%2011%20%7C%20Android-B87D18?style=for-the-badge)](https://github.com/SkyTripathy/vector-notes/releases)
[![Release](https://img.shields.io/badge/Release-v2.3.0-D69B36?style=for-the-badge)](https://github.com/SkyTripathy/vector-notes/releases/tag/v2.3.0)
[![Security](https://img.shields.io/badge/Encryption-AES--256--GCM-10b981?style=for-the-badge)](https://github.com/SkyTripathy/vector-notes)
[![License](https://img.shields.io/badge/License-MIT-475569?style=for-the-badge)](LICENSE)

[**⬇ Windows (`Vector-Notes-Setup.exe`)**](https://github.com/SkyTripathy/vector-notes/releases/download/v2.3.0/Vector-Notes-Setup.exe) · [**⬇ Android (`Vector-Notes.apk`)**](https://github.com/SkyTripathy/vector-notes/releases/download/v2.3.0/Vector-Notes.apk)

[Features](#-highlights) · [Cloud Sync](#%EF%B8%8F-cloud-sync-options) · [Shortcuts](#%EF%B8%8F-keyboard-shortcuts) · [Installation](#-download--installation) · [Build from Source](#%EF%B8%8F-building-from-source)

</div>

---

## ✨ About Vector Notes

**Vector Notes** brings the clarity and immediacy of macOS Apple Notes to **Windows and Android** — combining a serene, distraction-free writing canvas with structured folders, rich media blocks, voice typing, encrypted private notes, automatic recovery snapshots, and two-way cloud sync.

Your database lives locally on your machine first (`%APPDATA%\Vector Notes`) so the app launches instantaneously and works **100% offline** with zero accounts, telemetry, or lock-in.

| Pillar | What You Get |
| :--- | :--- |
| **Calm Editorial Design** | Warm Paper Light (`#FAF9F6`) & Soft Graphite Dark (`#1C1C1E`) themes with bundled **Inter** + **JetBrains Mono** typography. |
| **Zero-Data-Loss Storage** | Synchronous close-flush + queued atomic writes, `.bak` failover, and 30 automatic local recovery snapshots. |
| **Effortless Organization** | Drag-and-drop notes straight onto folders or **Quick Notes**, nested subfolders, and a compact `#tag` pill cloud. |
| **Cross-Platform Sync** | Sync **Windows ↔ Android** via private **Secret GitHub Gist**, or use **OneDrive / Google Drive / Dropbox** on desktop. |
| **True Privacy & Ownership** | Client-side **AES-256-GCM** password locking + 1-click Markdown folder export compatible with Apple Notes on Mac. |

---

## 🚀 Highlights

### 🎨 Calm, Uncluttered Writing Workspace
- **Eye-Friendly Palette & 5 Color Themes**: Soft Warm Paper (Light) and Soft Graphite (Dark) modes paired with **Amber, Ocean, Forest, Lavender, and Rose** accent themes.
- **Voice Typing (Groq Whisper)**: Click the toolbar Mic button or press `Ctrl+Shift+M` to dictate directly into any note using your free Groq API key (stored locally, never synced).
- **Resume Where You Left Off**: Reopening Vector Notes restores the exact note and folder/view you were working on last time.
- **Collapsible Panes & Focus Mode**: Collapse the Folders sidebar (`Ctrl+\`), Notes List (`Ctrl+Shift+L`), or enter centered **Focus Mode** (`Ctrl+Shift+F`).
- **List & Gallery Views**: Switch smoothly between a clean chronological note feed and visual Gallery cards.

### ⚡ Rich Writing Without Clutter
- **Slash Command Menu (`/`)**: Type `/` on any line to insert headings, interactive checklists, bullet/numbered lists, tables, blockquotes, code blocks, images, or link cards.
- **Floating Bubble Menu**: Highlight any text to format headings, **Bold**, *Italic*, Underline, Highlight, Inline Code, or Links cleanly without a heavy permanent toolbar.
- **Spotlight Command Palette (`Ctrl+K`)**: Jump to any note, folder, `#tag`, theme toggle, or Cloud Sync command from the keyboard.
- **Resizable Pasted Images**: Paste screenshots (`Ctrl+V`) and drag handles or pick presets (`25% / 50% / 75% / 100%`) with alignment controls. Media files are stored cleanly in `%APPDATA%\Vector Notes\media\`.
- **Smart Link & YouTube Cards**: Paste links or YouTube URLs to embed tidy preview cards with title, description, and thumbnail.

### 🛡️ Reliability, Backups & Built-in Updater
- **Guaranteed Save-on-Close**: Closing the app flushes active editor edits synchronously and drains disk writes before exiting.
- **30 Rolling Snapshots**: Automatic recovery snapshots in `%APPDATA%\Vector Notes\backups\` let you inspect or restore earlier states anytime under **Preferences → Backups & Recovery**.
- **Built-in GitHub Release Updater**: Check for new versions and download/install updates directly inside **Preferences → About** (plus automatic startup release checks).
- **Seamless Legacy Migration**: Existing notes, pasted images, and settings from earlier installs migrate automatically on first launch.

---

## ☁️ Cloud Sync Options

Configure sync anytime under **Preferences → Cloud Sync**:

1. **Cloud Folder Sync (Recommended for Windows)** — Point Vector Notes to a folder inside **OneDrive**, **Google Drive Desktop**, or **Dropbox**. Notes merge conflict-free by timestamp (`updatedAt`) and sync media attachments automatically.
2. **GitHub Cloud (Secret Gist)** — Paste a `gist`-scoped Personal Access Token to back up and sync encrypted + local notes in a private Secret Gist with full GitHub revision history.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + K` | Open Spotlight Command Palette |
| `Ctrl + N` | Create New Note |
| `Ctrl + S` | Force Save & Trigger Cloud Sync |
| `/` | Open Slash Block Menu in Editor |
| `Ctrl + \` | Toggle Folders Sidebar |
| `Ctrl + Shift + L` | Toggle Notes List |
| `Ctrl + Shift + F` | Toggle Focus Mode (`Esc` to exit) |
| `Ctrl + Shift + M` | Start / Stop Voice Typing |
| `Ctrl + Shift + 9` | Toggle Checklist |
| `Ctrl + B` / `I` / `U` | Bold / Italic / Underline |

---

## 📥 Download & Installation

### Option 1: Windows Setup Wizard (Recommended)
1. Download **[`Vector-Notes-Setup.exe`](https://github.com/SkyTripathy/vector-notes/releases/download/v2.3.0/Vector-Notes-Setup.exe)** from [**Releases**](https://github.com/SkyTripathy/vector-notes/releases).
2. Double-click to launch the Setup Wizard and install to `%LOCALAPPDATA%\Programs\Vector Notes` (existing notes and backups are preserved across upgrades).
3. Open **Vector Notes** from your Desktop or Start Menu.

### Option 2: Portable Edition
Run `release\Vector-Notes-win-x64\Vector Notes.exe` directly — no installation required.

### Option 3: Android App (`Vector-Notes.apk`)
1. Download **[`Vector-Notes.apk`](https://github.com/SkyTripathy/vector-notes/releases/download/v2.3.0/Vector-Notes.apk)** from [**Releases**](https://github.com/SkyTripathy/vector-notes/releases) onto your Android phone.
2. Open the APK to install *(allow "Install unknown apps" if Android prompts)*.
3. To sync with Windows: open **Preferences → Cloud Sync → GitHub Cloud**, paste the same `gist`-scoped GitHub token you use on desktop, and tap **Save**.
4. *(Optional)* Paste your free **Groq API key** in **Preferences → General → Voice Typing** to dictate notes on your phone too.

---

## 🛠️ Tech Stack

- **Desktop Runtime**: [Electron](https://www.electronjs.org/) v34
- **Android Runtime**: [Capacitor](https://capacitorjs.com/) (built automatically via GitHub Actions)
- **UI & State**: [React 18](https://react.dev/) · [TypeScript 5](https://www.typescriptlang.org/) · [Inter](https://rsms.me/inter/) & [JetBrains Mono](https://www.jetbrains.com/lp/mono/)
- **Rich Text Engine**: [TipTap / ProseMirror](https://tiptap.dev/)
- **Build & Packaging**: [Vite 6](https://vitejs.dev/) · esbuild · Native .NET Setup Wizard (`Vector-Notes-Setup.exe`)

---

## 🏗️ Building from Source

```bash
# 1. Clone repository
git clone https://github.com/SkyTripathy/vector-notes.git
cd vector-notes

# 2. Install dependencies
npm install

# 3. Start development mode
npm run dev

# 4. Build portable app & standalone Vector-Notes-Setup.exe
npm run package:all
```

Build outputs are placed in `release/`:
- `release/Vector-Notes-Setup.exe` — Self-contained Windows Setup Wizard
- `release/Vector-Notes-win-x64/` — Portable Windows application

---

## 📄 License

Licensed under the [MIT License](LICENSE).
