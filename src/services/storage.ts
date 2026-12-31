import { BackupSnapshotInfo, LinkMetadata, NotesDatabase, UpdateCheckResult } from '../types/note';
import { cleanVoiceTranscript } from '../utils/transcript';

declare global {
  interface Window {
    electronAPI?: {
      isElectron: boolean;
      loadDatabase: () => Promise<NotesDatabase & { _recoveredFrom?: string | null }>;
      saveDatabase: (data: NotesDatabase) => Promise<boolean>;
      createManualSnapshot: (data: NotesDatabase) => Promise<boolean>;
      listBackups: () => Promise<BackupSnapshotInfo[]>;
      restoreBackup: (filename: string) => Promise<NotesDatabase | null>;
      saveMedia: (dataUrl: string) => Promise<string>;
      openExternal: (url: string) => Promise<boolean>;
      fetchLinkMetadata: (url: string) => Promise<LinkMetadata>;
      pickCloudFolder: () => Promise<string | null>;
      cloudFolderRead: (folderPath: string) => Promise<NotesDatabase | null>;
      cloudFolderWrite: (folderPath: string, data: NotesDatabase) => Promise<boolean>;
      exportPdf: (htmlContent: string, title: string) => Promise<boolean>;
      saveFile: (content: string, defaultFilename: string, extensions: string[]) => Promise<boolean>;
      exportAllToFolder: (data: unknown) => Promise<boolean>;
      checkForUpdates: () => Promise<UpdateCheckResult>;
      downloadAndInstallUpdate: (downloadUrl: string) => Promise<boolean>;
      transcribeAudio: (
        audioBytes: ArrayBuffer,
        mimeType: string,
        apiKey: string,
        language?: string
      ) => Promise<{ text?: string; error?: string }>;
      onUpdateProgress: (cb: (percent: number) => void) => () => void;
      onFlushBeforeClose: (cb: () => Promise<void>) => () => void;
      minimizeWindow: () => void;
      maximizeWindow: () => void;
      closeWindow: () => void;
    };
  }
}

const STORAGE_KEY = 'vector_notes_local_db_v2';
const LEGACY_DOFF_KEY_V2 = 'doff_notes_local_db_v2';
const LEGACY_STORAGE_KEY = 'doff_notes_local_db_v1';

export function isElectron(): boolean {
  return typeof window !== 'undefined' && !!window.electronAPI?.isElectron;
}

const DEFAULT_DB: NotesDatabase = {
  version: 2,
  folders: [
    { id: 'notes-default', name: 'Notes', parentId: null, isExpanded: true, createdAt: Date.now(), order: 0 },
    { id: 'folder-projects', name: 'Projects', parentId: null, isExpanded: true, createdAt: Date.now() + 1, order: 1 },
    { id: 'folder-work', name: 'Work', parentId: null, isExpanded: true, createdAt: Date.now() + 2, order: 2 },
    { id: 'folder-personal', name: 'Personal', parentId: null, isExpanded: true, createdAt: Date.now() + 3, order: 3 },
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
      createdAt: Date.now(),
      updatedAt: Date.now(),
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

export async function loadDatabase(): Promise<NotesDatabase & { _recoveredFrom?: string | null }> {
  if (isElectron() && window.electronAPI) {
    try {
      const data = await window.electronAPI.loadDatabase();
      if (data && typeof data === 'object' && Array.isArray(data.notes) && Array.isArray(data.folders)) {
        return {
          ...DEFAULT_DB,
          ...data,
          settings: {
            ...DEFAULT_DB.settings,
            ...(data.settings || {}),
            cloudSync: {
              provider: data.settings?.cloudSync?.provider || 'none',
              autoSync: data.settings?.cloudSync?.autoSync ?? true,
              lastSyncedAt: data.settings?.cloudSync?.lastSyncedAt ?? null,
              lastSyncStatus: data.settings?.cloudSync?.lastSyncStatus || 'idle',
              ...(data.settings?.cloudSync || {}),
            },
          },
          deletedFolderIds: data.deletedFolderIds || {},
          permanentlyDeletedNoteIds: data.permanentlyDeletedNoteIds || {},
        };
      }
    } catch (err) {
      console.error('Failed to load from electron API:', err);
    }
  }

  // Android / Web fallback: try IndexedDB first (large quota), then localStorage
  const idbData = await idbLoadDatabase();
  if (idbData && typeof idbData === 'object' && Array.isArray(idbData.notes) && Array.isArray(idbData.folders)) {
    return {
      ...DEFAULT_DB,
      ...idbData,
      settings: {
        ...DEFAULT_DB.settings,
        ...(idbData.settings || {}),
        cloudSync: {
          provider: idbData.settings?.cloudSync?.provider || 'none',
          autoSync: idbData.settings?.cloudSync?.autoSync ?? true,
          lastSyncedAt: idbData.settings?.cloudSync?.lastSyncedAt ?? null,
          lastSyncStatus: idbData.settings?.cloudSync?.lastSyncStatus || 'idle',
          ...(idbData.settings?.cloudSync || {}),
        },
      },
      deletedFolderIds: idbData.deletedFolderIds || {},
      permanentlyDeletedNoteIds: idbData.permanentlyDeletedNoteIds || {},
    };
  }

  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem(LEGACY_DOFF_KEY_V2) ||
      localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_DB,
        ...parsed,
        settings: {
          ...DEFAULT_DB.settings,
          ...(parsed.settings || {}),
          cloudSync: {
            provider: parsed.settings?.cloudSync?.provider || 'none',
            autoSync: parsed.settings?.cloudSync?.autoSync ?? true,
            lastSyncedAt: parsed.settings?.cloudSync?.lastSyncedAt ?? null,
            lastSyncStatus: parsed.settings?.cloudSync?.lastSyncStatus || 'idle',
            ...(parsed.settings?.cloudSync || {}),
          },
        },
        deletedFolderIds: parsed.deletedFolderIds || {},
        permanentlyDeletedNoteIds: parsed.permanentlyDeletedNoteIds || {},
      };
    }
  } catch (err) {
    console.error('Failed to load from localStorage:', err);
  }

  return DEFAULT_DB;
}

const IDB_NAME = 'vector_notes_db';
const IDB_STORE = 'kv';
const IDB_KEY = 'primary_db';

function openNotesIdb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbLoadDatabase(): Promise<NotesDatabase | null> {
  const db = await openNotesIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(IDB_KEY);
      getReq.onsuccess = () => resolve((getReq.result as NotesDatabase) || null);
      getReq.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSaveDatabase(data: NotesDatabase): Promise<boolean> {
  const db = await openNotesIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(data, IDB_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function saveDatabase(db: NotesDatabase): Promise<boolean> {
  if (isElectron() && window.electronAPI) {
    try {
      return await window.electronAPI.saveDatabase(db);
    } catch (err) {
      console.error('Failed to save via electron API:', err);
    }
  }

  const savedIdb = await idbSaveDatabase(db);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    return true;
  } catch (err) {
    if (savedIdb) return true;
    console.error('Failed to save to localStorage:', err);
    return false;
  }
}

export async function createManualSnapshot(db: NotesDatabase): Promise<boolean> {
  if (isElectron() && window.electronAPI?.createManualSnapshot) {
    return window.electronAPI.createManualSnapshot(db);
  }
  return false;
}

export async function listBackups(): Promise<BackupSnapshotInfo[]> {
  if (isElectron() && window.electronAPI?.listBackups) {
    return window.electronAPI.listBackups();
  }
  return [];
}

export async function restoreBackup(filename: string): Promise<NotesDatabase | null> {
  if (isElectron() && window.electronAPI?.restoreBackup) {
    return window.electronAPI.restoreBackup(filename);
  }
  return null;
}

function compressDataUrlForMobile(dataUrl: string, maxDim = 1280, quality = 0.8): Promise<string> {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/webp', quality);
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    } catch {
      resolve(dataUrl);
    }
  });
}

export async function saveMediaAttachment(dataUrl: string): Promise<string> {
  if (isElectron() && window.electronAPI?.saveMedia) {
    return window.electronAPI.saveMedia(dataUrl);
  }
  return compressDataUrlForMobile(dataUrl);
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  if (isElectron() && window.electronAPI?.openExternal) {
    await window.electronAPI.openExternal(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export async function fetchLinkMetadata(url: string): Promise<LinkMetadata> {
  const fallbackDomain = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return 'link';
    }
  })();

  const ytMatch = url.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/
  );
  const ytId = ytMatch ? ytMatch[1] : null;

  if (isElectron() && window.electronAPI?.fetchLinkMetadata) {
    try {
      return await window.electronAPI.fetchLinkMetadata(url);
    } catch {}
  }

  return {
    url,
    title: ytId ? 'YouTube Video' : fallbackDomain,
    description: url,
    image: ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null,
    domain: ytId ? 'youtube.com' : fallbackDomain,
    videoId: ytId,
  };
}

export async function exportAllToFolder(db: NotesDatabase): Promise<boolean> {
  if (isElectron() && window.electronAPI?.exportAllToFolder) {
    return window.electronAPI.exportAllToFolder(db);
  }
  return false;
}

export async function exportPdf(htmlContent: string, title: string): Promise<boolean> {
  if (isElectron() && window.electronAPI) {
    return window.electronAPI.exportPdf(htmlContent, title);
  }

  const printWindow = window.open('', '_blank');
  if (!printWindow) return false;
  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>${title}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 40px; text-align: left; }
          h1, h2, h3 { color: #111; text-align: left; }
          img { max-width: 100%; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border: 1px solid #ddd; padding: 8px; }
        </style>
      </head>
      <body>
        ${htmlContent}
        <script>
          window.onload = function() {
            window.print();
            window.close();
          };
        </script>
      </body>
    </html>
  `);
  printWindow.document.close();
  return true;
}

export async function exportMarkdownFile(markdown: string, title: string): Promise<boolean> {
  const filename = `${title.replace(/[/\\?%*:|"<>]/g, '-') || 'Note'}.md`;

  if (isElectron() && window.electronAPI) {
    return window.electronAPI.saveFile(markdown, filename, ['md', 'markdown']);
  }

  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}

export async function checkForAppUpdates(): Promise<UpdateCheckResult> {
  if (isElectron() && window.electronAPI?.checkForUpdates) {
    return window.electronAPI.checkForUpdates();
  }
  return {
    currentVersion: '2.3.0',
    latestVersion: '2.3.0',
    hasUpdate: false,
    error: 'Auto-update check is available in desktop app mode.',
  };
}

export async function installAppUpdate(downloadUrl: string): Promise<boolean> {
  if (isElectron() && window.electronAPI?.downloadAndInstallUpdate) {
    return window.electronAPI.downloadAndInstallUpdate(downloadUrl);
  }
  return false;
}

export async function transcribeVoiceAudio(
  audioBytes: ArrayBuffer,
  mimeType: string,
  apiKey: string,
  language?: string
): Promise<{ text?: string; error?: string }> {
  if (isElectron() && window.electronAPI?.transcribeAudio) {
    return window.electronAPI.transcribeAudio(audioBytes, mimeType, apiKey, language);
  }

  // Direct HTTPS fallback for Android / Capacitor WebView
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
    const blob = new Blob([audioBytes], { type: safeMime });
    const form = new FormData();
    form.append('file', blob, `voice-note.${ext}`);
    form.append('model', 'whisper-large-v3-turbo');
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    form.append('prompt', 'Clean dictated note with natural punctuation and capitalization.');
    if (language && language !== 'auto') {
      form.append('language', language);
    }

    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cleanKey}` },
      body: form,
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { error: data?.error?.message || `Groq API error (${res.status})` };
    }

    let combinedText = '';
    if (Array.isArray(data?.segments) && data.segments.length > 0) {
      combinedText = data.segments
        .filter((seg: any) => {
          const noSpeech = typeof seg?.no_speech_prob === 'number' ? seg.no_speech_prob : 0;
          const avgLogProb = typeof seg?.avg_logprob === 'number' ? seg.avg_logprob : 0;
          return noSpeech <= 0.65 && avgLogProb >= -1.1;
        })
        .map((seg: any) => (typeof seg?.text === 'string' ? seg.text.trim() : ''))
        .filter(Boolean)
        .join(' ');
    } else {
      combinedText = typeof data?.text === 'string' ? data.text.trim() : '';
    }

    return { text: cleanVoiceTranscript(combinedText) };
  } catch (err: any) {
    return { error: err?.message || 'Failed to transcribe audio.' };
  }
}
