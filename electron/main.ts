import { app, BrowserWindow, ipcMain, dialog, nativeTheme, shell, protocol, net } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

// Register custom schemes for fast, lightweight local media attachments
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'vector-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
  {
    scheme: 'doff-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

// Set application identity to Vector Notes
app.setName('Vector Notes');
app.setAppUserModelId('com.vectornotes.app');

// Enable GPU optimizations for smooth rendering
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

let mainWindow: BrowserWindow | null = null;
let writeQueue: Promise<boolean> = Promise.resolve(true);
let lastSnapshotAt = 0;
let isSafeToClose = false;
let isClosingInProgress = false;

function getUserDataDir(): string {
  return app.getPath('userData');
}

function getDbPath(): string {
  return path.join(getUserDataDir(), 'notes-database.json');
}

function getBackupDbPath(): string {
  return path.join(getUserDataDir(), 'notes-database.bak.json');
}

function getBackupsDir(): string {
  return path.join(getUserDataDir(), 'backups');
}

function getMediaDir(): string {
  return path.join(getUserDataDir(), 'media');
}

function safeWriteAtomic(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const uniqueTmp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  fs.writeFileSync(uniqueTmp, content, 'utf-8');
  try {
    fs.renameSync(uniqueTmp, filePath);
  } catch (err) {
    // Windows EPERM fallback if target file is briefly held by scanner/indexer
    try {
      fs.copyFileSync(uniqueTmp, filePath);
      fs.unlinkSync(uniqueTmp);
    } catch (innerErr) {
      try {
        if (fs.existsSync(uniqueTmp)) fs.unlinkSync(uniqueTmp);
      } catch {}
      throw innerErr;
    }
  }
}

function createSnapshotIfNeeded(serializedJson: string, noteCount: number, force = false): void {
  const now = Date.now();
  const FIVE_MINUTES = 5 * 60 * 1000;
  if (!force && now - lastSnapshotAt < FIVE_MINUTES) return;

  try {
    const backupsDir = getBackupsDir();
    fs.mkdirSync(backupsDir, { recursive: true });
    const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
    const snapshotName = `snapshot-${stamp}-n${noteCount}.json`;
    const snapshotPath = path.join(backupsDir, snapshotName);
    safeWriteAtomic(snapshotPath, serializedJson);
    lastSnapshotAt = now;

    // Keep last 30 snapshots
    const files = fs
      .readdirSync(backupsDir)
      .filter((f) => f.startsWith('snapshot-') && f.endsWith('.json'))
      .sort()
      .reverse();

    for (let i = 30; i < files.length; i++) {
      try {
        fs.unlinkSync(path.join(backupsDir, files[i]));
      } catch {}
    }
  } catch (err) {
    console.error('Failed to create snapshot backup:', err);
  }
}

function findLatestValidBackup(): { data: any; source: string } | null {
  const candidates: string[] = [];
  const bakPath = getBackupDbPath();
  if (fs.existsSync(bakPath)) candidates.push(bakPath);

  const backupsDir = getBackupsDir();
  if (fs.existsSync(backupsDir)) {
    const snaps = fs
      .readdirSync(backupsDir)
      .filter((f) => f.startsWith('snapshot-') && f.endsWith('.json'))
      .sort()
      .reverse();
    for (const s of snaps) {
      candidates.push(path.join(backupsDir, s));
    }
  }

  for (const candidate of candidates) {
    try {
      const raw = fs.readFileSync(candidate, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.notes) && Array.isArray(parsed.folders)) {
        return { data: parsed, source: path.basename(candidate) };
      }
    } catch {
      // Try next older candidate
    }
  }
  return null;
}

function getInitialDatabase(): any {
  const now = Date.now();
  return {
    version: 2,
    folders: [
      { id: 'notes-default', name: 'Notes', parentId: null, isExpanded: true, createdAt: now, order: 0 },
      { id: 'folder-projects', name: 'Projects', parentId: null, isExpanded: true, createdAt: now + 1, order: 1 },
      { id: 'folder-work', name: 'Work', parentId: null, isExpanded: true, createdAt: now + 2, order: 2 },
      { id: 'folder-personal', name: 'Personal', parentId: null, isExpanded: true, createdAt: now + 3, order: 3 },
    ],
    notes: [
      {
        id: 'welcome-note',
        folderId: 'notes-default',
        title: 'Welcome to Vector Notes',
        snippet: 'Your fast, private, modern workspace for notes, diagrams, links, and cloud sync...',
        contentHtml: `
          <h1>Welcome to Vector Notes</h1>
          <p>Your modern, reliable workspace crafted for daily writing — with automatic backups, instant undo, smart tags, resizable images, rich link previews, and optional cloud sync.</p>
          <h2>✨ Highlights</h2>
          <ul>
            <li><strong>Zero Data Loss</strong>: Atomic saves, automatic local snapshots, and instant Undo if you delete a note.</li>
            <li><strong>Press <code>Ctrl + K</code></strong>: Open the Spotlight Command Palette to jump anywhere in milliseconds.</li>
            <li><strong>Easy Cloud Sync</strong>: Sync automatically via OneDrive / Google Drive / Dropbox folder, or privately via GitHub Cloud in Settings.</li>
            <li><strong>Rich Media</strong>: Paste screenshots (resize cleanly by dragging corners) or paste any URL/YouTube link for rich preview cards.</li>
            <li><strong>Client-Side Encryption</strong>: Lock sensitive notes with AES-256-GCM encryption.</li>
          </ul>
          <p></p>
        `,
        isPinned: true,
        isDeleted: false,
        deletedAt: null,
        isLocked: false,
        tags: ['welcome'],
        thumbnail: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'note-shortcuts',
        folderId: 'notes-default',
        title: 'Keyboard Shortcuts & Tips',
        snippet: 'Master Vector Notes with quick keyboard shortcuts...',
        contentHtml: `
          <h1>Keyboard Shortcuts &amp; Tips</h1>
          <p>Write faster without leaving your keyboard:</p>
          <ul>
            <li><code>Ctrl + K</code> &mdash; Command Palette (search notes, switch theme, quick actions)</li>
            <li><code>Ctrl + N</code> &mdash; Create a new note</li>
            <li><code>Ctrl + S</code> &mdash; Force save &amp; trigger Cloud Sync</li>
            <li><code>Ctrl + \\</code> &mdash; Collapse / show Folders sidebar</li>
            <li><code>Ctrl + Shift + L</code> &mdash; Collapse / show Notes list</li>
            <li><code>Ctrl + Shift + F</code> &mdash; Focus Mode (<code>Esc</code> to exit)</li>
            <li><code>Ctrl + Shift + 9</code> &mdash; Checklist</li>
          </ul>
          <h2>Quick Checklist</h2>
          <ul data-type="taskList">
            <li data-type="taskItem" data-checked="true">Upgrade to Vector Notes</li>
            <li data-type="taskItem" data-checked="false">Connect Cloud Sync in Settings (optional)</li>
            <li data-type="taskItem" data-checked="false">Press Ctrl+K to test Spotlight Search</li>
          </ul>
          <p></p>
        `,
        isPinned: false,
        isDeleted: false,
        deletedAt: null,
        isLocked: false,
        tags: ['tips'],
        thumbnail: null,
        createdAt: now - 3600000,
        updatedAt: now - 3600000,
      },
    ],
    settings: {
      theme: 'system',
      sortBy: 'updatedAt',
      sortDirection: 'desc',
      viewMode: 'list',
      lockVerifier: null,
      lockHint: '',
      cloudSync: {
        provider: 'none',
        autoSync: true,
        lastSyncedAt: null,
        lastSyncStatus: 'idle',
      },
    },
    deletedFolderIds: {},
    permanentlyDeletedNoteIds: {},
  };
}

function createWindow(): void {
  let iconPath = path.join(__dirname, '..', 'resources', 'icon.ico');
  if (!fs.existsSync(iconPath)) {
    iconPath = path.join(__dirname, '..', 'resources', 'icon.png');
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 780,
    minHeight: 520,
    title: 'Vector Notes',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      spellcheck: true,
    },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1C1C1E' : '#FAF9F6',
    show: false,
  });

  isSafeToClose = false;
  isClosingInProgress = false;

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // Bulletproof close handler: flush editor + finish disk writeQueue before closing window
  mainWindow.on('close', (e) => {
    if (isSafeToClose) return;
    e.preventDefault();
    if (isClosingInProgress || !mainWindow) return;
    isClosingInProgress = true;

    const finalizeClose = () => {
      writeQueue
        .catch(() => false)
        .finally(() => {
          isSafeToClose = true;
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.destroy();
          }
        });
    };

    const safetyTimeout = setTimeout(finalizeClose, 1800);
    ipcMain.once('app:flush-complete', () => {
      clearTimeout(safetyTimeout);
      finalizeClose();
    });

    try {
      mainWindow.webContents.send('app:flush-before-close');
    } catch {
      clearTimeout(safetyTimeout);
      finalizeClose();
    }
  });

  // Always open external URLs in the system's real web browser instead of spawning blank Chromium windows
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');

  if (devUrl) {
    mainWindow.loadURL(devUrl).catch(() => {
      if (fs.existsSync(indexPath)) {
        mainWindow?.loadFile(indexPath);
      }
    });
  } else {
    mainWindow.loadFile(indexPath);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Clean HTML to Markdown for Apple Notes export
function richHtmlToMarkdown(html: string): string {
  if (!html) return '';
  return html
    .replace(/<h1[^>]*>(.*?)<\/h1>/gi, '# $1\n\n')
    .replace(/<h2[^>]*>(.*?)<\/h2>/gi, '## $1\n\n')
    .replace(/<h3[^>]*>(.*?)<\/h3>/gi, '### $1\n\n')
    .replace(/<li[^>]*data-type="taskItem"[^>]*data-checked="true"[^>]*>(.*?)<\/li>/gis, '- [x] $1\n')
    .replace(/<li[^>]*data-type="taskItem"[^>]*data-checked="false"[^>]*>(.*?)<\/li>/gis, '- [ ] $1\n')
    .replace(/<li[^>]*>(.*?)<\/li>/gis, '- $1\n')
    .replace(/<strong[^>]*>(.*?)<\/strong>/gis, '**$1**')
    .replace(/<b[^>]*>(.*?)<\/b>/gis, '**$1**')
    .replace(/<em[^>]*>(.*?)<\/em>/gis, '*$1*')
    .replace(/<i[^>]*>(.*?)<\/i>/gis, '*$1*')
    .replace(/<code[^>]*>(.*?)<\/code>/gis, '`$1`')
    .replace(/<a[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gis, '[$2]($1)')
    .replace(/<img[^>]*src="([^"]*)"[^>]*>/gis, '![image]($1)\n\n')
    .replace(/<div[^>]*data-link-card[^>]*data-url="([^"]*)"[^>]*><\/div>/gis, '[$1]($1)\n\n')
    .replace(/<p[^>]*>(.*?)<\/p>/gis, '$1\n\n')
    .replace(/<hr\s*\/?>/gi, '---\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function getFolderPath(folderId: string, folders: any[]): string {
  if (folderId === 'notes-default') return 'Notes';
  if (folderId === 'quick-notes') return 'Quick Notes';

  const folder = folders.find((f: any) => f.id === folderId);
  if (!folder) return 'Notes';

  const cleanName = (folder.name || 'Folder').replace(/[/\\?%*:|"<>]/g, '_');
  if (folder.parentId) {
    const parentPath = getFolderPath(folder.parentId, folders);
    return path.join(parentPath, cleanName);
  }
  return cleanName;
}

function exportDatabaseToFolder(data: any, targetDir: string): boolean {
  try {
    const notesRootDir = path.join(targetDir, 'Vector Notes');
    fs.mkdirSync(notesRootDir, { recursive: true });

    // Master JSON backup
    const backupPath = path.join(notesRootDir, 'Notes-Backup.json');
    fs.writeFileSync(backupPath, JSON.stringify(data, null, 2), 'utf-8');

    const folders = Array.isArray(data.folders) ? data.folders : [];
    for (const f of folders) {
      const relPath = getFolderPath(f.id, folders);
      fs.mkdirSync(path.join(notesRootDir, relPath), { recursive: true });
    }

    const usedPaths = new Set<string>();

    if (Array.isArray(data.notes)) {
      for (const note of data.notes) {
        if (note.isDeleted) continue;
        const relFolderPath = getFolderPath(note.folderId, folders);
        const folderDir = path.join(notesRootDir, relFolderPath);
        fs.mkdirSync(folderDir, { recursive: true });

        const baseTitle = (note.title || 'Untitled Note').replace(/[/\\?%*:|"<>]/g, '_').slice(0, 80) || 'Untitled Note';
        let notePath = path.join(folderDir, `${baseTitle}.md`);
        let counter = 2;
        while (usedPaths.has(notePath.toLowerCase())) {
          notePath = path.join(folderDir, `${baseTitle} (${counter}).md`);
          counter++;
        }
        usedPaths.add(notePath.toLowerCase());

        const content = note.isLocked
          ? `<!-- LOCKED NOTE -->\n# ${note.title}\n*(This note is password protected)*`
          : richHtmlToMarkdown(note.contentHtml);

        fs.writeFileSync(notePath, content, 'utf-8');
      }
    }
    return true;
  } catch (err) {
    console.error('Failed to export notes to folder:', err);
    return false;
  }
}

// ---------- IPC Handlers ----------

ipcMain.handle('notes:load-database', async () => {
  const dbPath = getDbPath();

  // 1. Try primary database
  if (fs.existsSync(dbPath)) {
    try {
      const raw = fs.readFileSync(dbPath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.notes) && Array.isArray(parsed.folders)) {
        // Ensure a fresh startup snapshot exists
        createSnapshotIfNeeded(raw, parsed.notes.length, false);
        return { ...parsed, _recoveredFrom: null };
      }
    } catch (err) {
      console.error('Primary database unreadable or corrupt:', err);
      // Preserve corrupt file for user inspection — NEVER destroy it!
      try {
        const corruptCopy = path.join(getUserDataDir(), `notes-database.corrupt-${Date.now()}.json`);
        fs.copyFileSync(dbPath, corruptCopy);
      } catch {}
    }

    // 2. Primary failed — attempt automatic recovery from backup/snapshot
    const backup = findLatestValidBackup();
    if (backup) {
      try {
        safeWriteAtomic(dbPath, JSON.stringify(backup.data, null, 2));
        return { ...backup.data, _recoveredFrom: backup.source };
      } catch {}
      return { ...backup.data, _recoveredFrom: backup.source };
    }
  } else {
    // Primary missing — check if backup exists before creating initial DB!
    const backup = findLatestValidBackup();
    if (backup) {
      try {
        safeWriteAtomic(dbPath, JSON.stringify(backup.data, null, 2));
        return { ...backup.data, _recoveredFrom: backup.source };
      } catch {}
      return { ...backup.data, _recoveredFrom: backup.source };
    }
  }

  // 3. First ever run — create clean initial database
  const initial = getInitialDatabase();
  try {
    safeWriteAtomic(dbPath, JSON.stringify(initial, null, 2));
  } catch (err) {
    console.error('Failed to write initial database file:', err);
  }
  return initial;
});

ipcMain.handle('notes:save-database', async (_event, data: any) => {
  writeQueue = writeQueue.then(async () => {
    const dbPath = getDbPath();
    const bakPath = getBackupDbPath();
    try {
      if (!data || !Array.isArray(data.notes) || !Array.isArray(data.folders)) {
        console.error('Refusing to save invalid database payload');
        return false;
      }

      const serialized = JSON.stringify(data, null, 2);

      // Rotate previous valid database into .bak before replacing
      if (fs.existsSync(dbPath)) {
        try {
          fs.copyFileSync(dbPath, bakPath);
        } catch {}
      }

      safeWriteAtomic(dbPath, serialized);
      createSnapshotIfNeeded(serialized, data.notes.length, false);
      return true;
    } catch (err) {
      console.error('Failed to save database file:', err);
      return false;
    }
  });

  return writeQueue;
});

ipcMain.handle('notes:create-manual-snapshot', async (_event, data: any) => {
  try {
    const serialized = JSON.stringify(data, null, 2);
    createSnapshotIfNeeded(serialized, Array.isArray(data?.notes) ? data.notes.length : 0, true);
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('notes:list-backups', async () => {
  const backupsDir = getBackupsDir();
  const result: Array<{ filename: string; createdAt: number; noteCount: number; sizeBytes: number }> = [];
  if (!fs.existsSync(backupsDir)) return result;

  const files = fs
    .readdirSync(backupsDir)
    .filter((f) => f.startsWith('snapshot-') && f.endsWith('.json'))
    .sort()
    .reverse();

  for (const filename of files) {
    try {
      const fullPath = path.join(backupsDir, filename);
      const stat = fs.statSync(fullPath);
      const countMatch = filename.match(/-n(\d+)\.json$/);
      let noteCount = countMatch ? parseInt(countMatch[1], 10) : 0;
      if (!countMatch) {
        const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
        noteCount = Array.isArray(parsed?.notes) ? parsed.notes.length : 0;
      }
      result.push({
        filename,
        createdAt: stat.mtimeMs,
        noteCount,
        sizeBytes: stat.size,
      });
    } catch {}
  }

  return result;
});

ipcMain.handle('notes:restore-backup', async (_event, filename: string) => {
  try {
    const safeName = path.basename(filename);
    const snapPath = path.join(getBackupsDir(), safeName);
    if (!fs.existsSync(snapPath)) return null;

    const raw = fs.readFileSync(snapPath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.notes) || !Array.isArray(parsed.folders)) {
      return null;
    }

    // Save current DB as a safety snapshot before overwriting!
    const dbPath = getDbPath();
    if (fs.existsSync(dbPath)) {
      try {
        const currentRaw = fs.readFileSync(dbPath, 'utf-8');
        const currentParsed = JSON.parse(currentRaw);
        createSnapshotIfNeeded(currentRaw, currentParsed?.notes?.length || 0, true);
      } catch {}
    }

    safeWriteAtomic(dbPath, JSON.stringify(parsed, null, 2));
    return parsed;
  } catch (err) {
    console.error('Failed to restore backup:', err);
    return null;
  }
});

// Save pasted/uploaded image to local media folder and return light vector-media:// URL
ipcMain.handle('notes:save-media', async (_event, dataUrl: string) => {
  try {
    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) return dataUrl;

    const mimeType = match[1];
    const base64Body = match[2];
    let ext = 'png';
    if (mimeType.includes('jpeg') || mimeType.includes('jpg')) ext = 'jpg';
    else if (mimeType.includes('webp')) ext = 'webp';
    else if (mimeType.includes('gif')) ext = 'gif';
    else if (mimeType.includes('svg')) ext = 'svg';

    const buffer = Buffer.from(base64Body, 'base64');
    const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 20);
    const filename = `${hash}.${ext}`;

    const mediaDir = getMediaDir();
    fs.mkdirSync(mediaDir, { recursive: true });
    const filePath = path.join(mediaDir, filename);
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, buffer);
    }

    return `vector-media://local/${filename}`;
  } catch (err) {
    console.error('Failed to store media attachment:', err);
    return dataUrl;
  }
});

// Open external link safely in default browser
ipcMain.handle('notes:open-external', async (_event, url: string) => {
  if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
    await shell.openExternal(url);
    return true;
  }
  return false;
});

// Fetch link preview metadata (YouTube oEmbed or HTML OpenGraph meta) cleanly with timeout
ipcMain.handle('notes:fetch-link-metadata', async (_event, rawUrl: string) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);

  const extractDomain = (u: string) => {
    try {
      return new URL(u).hostname.replace(/^www\./, '');
    } catch {
      return 'link';
    }
  };

  const ytMatch = rawUrl.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/
  );
  const ytId = ytMatch ? ytMatch[1] : null;
  const domain = extractDomain(rawUrl);

  try {
    if (ytId) {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${ytId}`
      )}&format=json`;
      const res = await fetch(oembedUrl, { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) {
        const json: any = await res.json();
        return {
          url: rawUrl,
          title: json.title || 'YouTube Video',
          description: json.author_name ? `YouTube • ${json.author_name}` : 'youtube.com',
          image: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
          domain: 'youtube.com',
          videoId: ytId,
        };
      }
      return {
        url: rawUrl,
        title: 'YouTube Video',
        description: 'Click to watch on YouTube',
        image: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
        domain: 'youtube.com',
        videoId: ytId,
      };
    }

    const res = await fetch(rawUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
      },
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return { url: rawUrl, title: domain, description: rawUrl, image: null, domain, videoId: null };
    }

    const html = await res.text();
    const headChunk = html.slice(0, 60000);

    const getMeta = (prop: string): string | null => {
      const r1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i');
      const r2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i');
      return headChunk.match(r1)?.[1] || headChunk.match(r2)?.[1] || null;
    };

    const titleTag = headChunk.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim();
    const title = getMeta('og:title') || getMeta('twitter:title') || titleTag || domain;
    const description = getMeta('og:description') || getMeta('description') || rawUrl;
    let image = getMeta('og:image') || getMeta('twitter:image') || null;
    if (image && image.startsWith('/')) {
      try {
        image = new URL(image, rawUrl).toString();
      } catch {}
    }

    return {
      url: rawUrl,
      title: title.slice(0, 140),
      description: description.slice(0, 180),
      image,
      domain,
      videoId: null,
    };
  } catch {
    clearTimeout(timeout);
    return {
      url: rawUrl,
      title: ytId ? 'YouTube Video' : domain,
      description: rawUrl,
      image: ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null,
      domain,
      videoId: ytId,
    };
  }
});

// Cloud Folder Sync IPC (Works seamlessly with OneDrive, Google Drive Desktop, Dropbox, etc.)
ipcMain.handle('notes:pick-cloud-folder', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Cloud Folder (OneDrive, Google Drive, Dropbox, etc.)',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('notes:cloud-folder-read', async (_event, folderPath: string) => {
  try {
    if (!folderPath || !fs.existsSync(folderPath)) return null;
    let syncFile = path.join(folderPath, 'vector-notes-cloud.json');
    if (!fs.existsSync(syncFile)) {
      const legacySyncFile = path.join(folderPath, 'doff-notes-cloud.json');
      if (fs.existsSync(legacySyncFile)) {
        syncFile = legacySyncFile;
      } else {
        return null;
      }
    }

    // Also pull any new media files from cloud media folder to local media folder
    const cloudMediaDir = path.join(folderPath, 'media');
    const localMediaDir = getMediaDir();
    if (fs.existsSync(cloudMediaDir)) {
      fs.mkdirSync(localMediaDir, { recursive: true });
      for (const file of fs.readdirSync(cloudMediaDir)) {
        const src = path.join(cloudMediaDir, file);
        const dest = path.join(localMediaDir, file);
        if (!fs.existsSync(dest) && fs.statSync(src).isFile()) {
          try {
            fs.copyFileSync(src, dest);
          } catch {}
        }
      }
    }

    const raw = fs.readFileSync(syncFile, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to read cloud folder sync file:', err);
    return null;
  }
});

ipcMain.handle('notes:cloud-folder-write', async (_event, folderPath: string, data: any) => {
  try {
    if (!folderPath) return false;
    fs.mkdirSync(folderPath, { recursive: true });

    // Sync local media folder -> cloud media folder
    const localMediaDir = getMediaDir();
    const cloudMediaDir = path.join(folderPath, 'media');
    if (fs.existsSync(localMediaDir)) {
      fs.mkdirSync(cloudMediaDir, { recursive: true });
      for (const file of fs.readdirSync(localMediaDir)) {
        const src = path.join(localMediaDir, file);
        const dest = path.join(cloudMediaDir, file);
        if (!fs.existsSync(dest) && fs.statSync(src).isFile()) {
          try {
            fs.copyFileSync(src, dest);
          } catch {}
        }
      }
    }

    const syncFile = path.join(folderPath, 'vector-notes-cloud.json');
    safeWriteAtomic(syncFile, JSON.stringify(data, null, 2));
    return true;
  } catch (err) {
    console.error('Failed to write cloud folder sync file:', err);
    return false;
  }
});

ipcMain.handle('notes:export-all-to-folder', async (_event, data: any) => {
  if (!mainWindow) return false;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Destination Folder to Export Vector Notes (for Apple Notes import)',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return false;
  return exportDatabaseToFolder(data, result.filePaths[0]);
});

function resolveMediaUrlsToDataUrls(html: string): string {
  if (!html || (!html.includes('vector-media://') && !html.includes('doff-media://'))) return html;
  return html.replace(/(?:vector|doff)-media:\/\/local\/([^"'\s)]+)/gi, (fullMatch, rawFile) => {
    try {
      const filename = path.basename(decodeURIComponent(rawFile));
      const filePath = path.join(getMediaDir(), filename);
      if (!fs.existsSync(filePath)) return fullMatch;
      const ext = path.extname(filename).toLowerCase().replace('.', '');
      const mime =
        ext === 'jpg' || ext === 'jpeg'
          ? 'image/jpeg'
          : ext === 'webp'
          ? 'image/webp'
          : ext === 'gif'
          ? 'image/gif'
          : ext === 'svg'
          ? 'image/svg+xml'
          : 'image/png';
      const b64 = fs.readFileSync(filePath).toString('base64');
      return `data:${mime};base64,${b64}`;
    } catch {
      return fullMatch;
    }
  });
}

ipcMain.handle('notes:export-pdf', async (_event, htmlContent: string, title: string) => {
  if (!mainWindow) return false;

  const { filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Note as PDF',
    defaultPath: `${title || 'Note'}.pdf`,
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });

  if (!filePath) return false;

  const resolvedHtml = resolveMediaUrlsToDataUrls(htmlContent);

  const printWindow = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true },
  });

  const fullHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <title>${title}</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            margin: 40px;
            color: #111;
            line-height: 1.6;
            text-align: left;
          }
          h1, h2, h3 { color: #111; text-align: left; }
          img { max-width: 100%; height: auto; border-radius: 6px; }
          table { border-collapse: collapse; width: 100%; margin: 16px 0; }
          th, td { border: 1px solid #ccc; padding: 8px 12px; }
          pre { background: #f4f4f4; padding: 12px; border-radius: 6px; }
          ul[data-type="taskList"] { list-style: none; padding-left: 0; }
          li[data-type="taskItem"] { display: flex; align-items: center; margin: 4px 0; }
        </style>
      </head>
      <body>
        ${resolvedHtml}
      </body>
    </html>
  `;

  await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(fullHtml)}`);
  try {
    const pdfData = await printWindow.webContents.printToPDF({
      printBackground: true,
      margins: { marginType: 'default' },
    });
    fs.writeFileSync(filePath, pdfData);
    printWindow.close();
    return true;
  } catch (err) {
    console.error('PDF export failed:', err);
    printWindow.close();
    return false;
  }
});

ipcMain.handle(
  'notes:save-file',
  async (_event, content: string, defaultFilename: string, extensions: string[]) => {
    if (!mainWindow) return false;
    const { filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Save File',
      defaultPath: defaultFilename,
      filters: [{ name: 'Document', extensions }],
    });
    if (!filePath) return false;
    try {
      fs.writeFileSync(filePath, content, 'utf-8');
      return true;
    } catch (err) {
      console.error('Failed to save file:', err);
      return false;
    }
  }
);

function cleanVoiceTranscript(rawText: string): string {
  if (!rawText) return '';
  let text = rawText.trim();

  // Drop common Whisper silence/pause hallucinations when they make up the whole clip
  const normalizedLower = text.toLowerCase().replace(/[.!?,]/g, '').trim();
  const hallucinations = new Set([
    'thank you',
    'thanks',
    'thank you for watching',
    'thanks for watching',
    'please subscribe',
    'subscribe',
    'bye',
    'you',
    'subtitle by',
    'subtitles by',
    'amaraorg',
  ]);
  if (hallucinations.has(normalizedLower) || /subtitles by|thank you for watching|thanks for watching/i.test(text)) {
    return '';
  }

  // Strip filler sounds / hesitation pauses (um, uh, hmm, er, ah)
  text = text.replace(/\b(u+m+|u+h+|h+m+|e+r+m*|a+h+)\b[,.]?\s*/gi, '');
  // Collapse pause ellipses and repeated spaces
  text = text.replace(/\.{3,}/g, ' ').replace(/\s{2,}/g, ' ');
  // Clean stray spaces before punctuation & stray leading commas/dots
  text = text.replace(/\s+([,.!?;:])/g, '$1').replace(/^[,.;:\s]+/, '').trim();
  // Collapse double punctuation created by removing filler words
  text = text.replace(/([,.!?;:])\1+/g, '$1').replace(/,\s*\./g, '.');

  if (text.length > 0 && /^[a-z]/.test(text)) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return text.trim();
}

ipcMain.handle(
  'notes:transcribe-audio',
  async (
    _event,
    audioBytes: ArrayBuffer | Uint8Array,
    mimeType: string,
    apiKey: string,
    language?: string
  ) => {
    const cleanKey = (apiKey || '').trim();
    if (!cleanKey) {
      return { error: 'Missing Groq API key. Add it in Preferences → General.' };
    }
    try {
      const safeMime = mimeType || 'audio/webm';
      const ext = safeMime.includes('ogg')
        ? 'ogg'
        : safeMime.includes('mp4') || safeMime.includes('m4a')
        ? 'm4a'
        : safeMime.includes('wav')
        ? 'wav'
        : 'webm';
      const uint8 = audioBytes instanceof Uint8Array ? audioBytes : new Uint8Array(audioBytes);
      const buffer = Buffer.from(uint8.buffer, uint8.byteOffset, uint8.byteLength);
      const blob = new Blob([buffer], { type: safeMime });

      const form = new FormData();
      form.append('file', blob, `voice-note.${ext}`);
      form.append('model', 'whisper-large-v3-turbo');
      form.append('response_format', 'verbose_json');
      form.append('temperature', '0');
      form.append(
        'prompt',
        'Clean dictated note with natural punctuation and capitalization.'
      );
      if (language && language !== 'auto') {
        form.append('language', language);
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cleanKey}`,
        },
        body: form,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.error?.message || `Groq API error (${res.status})`;
        return { error: msg };
      }

      // Filter out pause/silence segments using Whisper confidence metrics when available
      let combinedText = '';
      if (Array.isArray(data?.segments) && data.segments.length > 0) {
        const kept = data.segments.filter((seg: any) => {
          const noSpeech = typeof seg?.no_speech_prob === 'number' ? seg.no_speech_prob : 0;
          const avgLogProb = typeof seg?.avg_logprob === 'number' ? seg.avg_logprob : 0;
          if (noSpeech > 0.65) return false;
          if (avgLogProb < -1.1) return false;
          return true;
        });
        combinedText = kept
          .map((seg: any) => (typeof seg?.text === 'string' ? seg.text.trim() : ''))
          .filter(Boolean)
          .join(' ');
      } else {
        combinedText = typeof data?.text === 'string' ? data.text.trim() : '';
      }

      return { text: cleanVoiceTranscript(combinedText) };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { error: 'Transcription timed out. Check your internet connection.' };
      }
      return { error: err?.message || 'Failed to transcribe audio.' };
    }
  }
);

ipcMain.on('window:minimize', () => mainWindow?.minimize());
ipcMain.on('window:maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow?.maximize();
  }
});
ipcMain.on('window:close', () => mainWindow?.close());

function getAppVersionString(): string {
  try {
    const pkgPath = path.join(__dirname, '..', 'package.json');
    if (fs.existsSync(pkgPath)) {
      const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
      if (parsed?.version) return String(parsed.version).replace(/^v/i, '');
    }
  } catch {}
  return app.getVersion().replace(/^v/i, '') || '2.0.0';
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

ipcMain.handle('notes:check-for-updates', async () => {
  const currentVersion = getAppVersionString();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    let res = await fetch('https://api.github.com/repos/SkyTripathy/vector-notes/releases/latest', {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Vector-Notes-Updater',
      },
    });
    if (res.status === 404) {
      res = await fetch('https://api.github.com/repos/SkyTripathy/doff-notes/releases/latest', {
        signal: controller.signal,
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Vector-Notes-Updater',
        },
      });
    }
    clearTimeout(timeout);
    if (!res.ok) {
      return {
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        error: `GitHub returned status ${res.status}`,
      };
    }

    const release: any = await res.json();
    const latestVersion = String(release.tag_name || currentVersion).replace(/^v/i, '');
    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
    const exeAsset = Array.isArray(release.assets)
      ? release.assets.find((a: any) => String(a.name || '').toLowerCase().endsWith('.exe'))
      : null;

    return {
      currentVersion,
      latestVersion,
      hasUpdate,
      releaseName: release.name || `v${latestVersion}`,
      releaseNotes: release.body || '',
      downloadUrl: exeAsset?.browser_download_url || null,
      releaseUrl: release.html_url || 'https://github.com/SkyTripathy/vector-notes/releases',
    };
  } catch (err: any) {
    clearTimeout(timeout);
    return {
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      error: err?.message || 'Unable to reach GitHub. Check your internet connection.',
    };
  }
});

ipcMain.handle('notes:download-and-install-update', async (_event, downloadUrl: string) => {
  if (!downloadUrl || !downloadUrl.startsWith('https://')) return false;
  try {
    const res = await fetch(downloadUrl, {
      headers: { 'User-Agent': 'Vector-Notes-Updater' },
    });
    if (!res.ok || !res.body) return false;

    const total = Number(res.headers.get('content-length') || 0);
    const destPath = path.join(app.getPath('temp'), 'Vector-Notes-Setup-Update.exe');
    const chunks: Uint8Array[] = [];
    let received = 0;

    const reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.length;
        if (total > 0) {
          const pct = Math.min(99, Math.round((received / total) * 100));
          mainWindow?.webContents.send('update:progress', pct);
        }
      }
    }

    const finalBuf = Buffer.concat(chunks);
    if (finalBuf.length < 1000000) {
      return false;
    }

    fs.writeFileSync(destPath, finalBuf);
    mainWindow?.webContents.send('update:progress', 100);

    // Wait for any pending DB writes before launching installer
    await writeQueue.catch(() => false);
    isSafeToClose = true;

    spawn(destPath, ['/silent'], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => {
      app.quit();
    }, 300);

    return true;
  } catch (err) {
    console.error('Update download failed:', err);
    return false;
  }
});

function migrateLegacyDoffNotesData(): void {
  try {
    const targetDb = getDbPath();
    if (fs.existsSync(targetDb)) return;

    const legacyDir = path.join(app.getPath('appData'), 'Doff Notes');
    const legacyDb = path.join(legacyDir, 'notes-database.json');
    if (!fs.existsSync(legacyDb)) return;

    fs.mkdirSync(getUserDataDir(), { recursive: true });
    fs.copyFileSync(legacyDb, targetDb);

    const legacyBak = path.join(legacyDir, 'notes-database.bak.json');
    if (fs.existsSync(legacyBak)) {
      fs.copyFileSync(legacyBak, getBackupDbPath());
    }
    const legacyBackups = path.join(legacyDir, 'backups');
    if (fs.existsSync(legacyBackups)) {
      fs.cpSync(legacyBackups, getBackupsDir(), { recursive: true });
    }
    const legacyMedia = path.join(legacyDir, 'media');
    if (fs.existsSync(legacyMedia)) {
      fs.cpSync(legacyMedia, getMediaDir(), { recursive: true });
    }
  } catch (err) {
    console.warn('Legacy Doff Notes migration note:', err);
  }
}

app.whenReady().then(() => {
  migrateLegacyDoffNotesData();

  const handleMediaRequest = (request: Request) => {
    try {
      const url = new URL(request.url);
      const filename = path.basename(decodeURIComponent(url.pathname));
      const fullPath = path.join(getMediaDir(), filename);
      if (fs.existsSync(fullPath)) {
        return net.fetch(pathToFileURL(fullPath).toString());
      }
    } catch (err) {
      console.error('media protocol error:', err);
    }
    return new Response('Not found', { status: 404 });
  };

  protocol.handle('vector-media', handleMediaRequest);
  protocol.handle('doff-media', handleMediaRequest);

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
