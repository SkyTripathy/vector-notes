import { CloudSyncSettings, Folder, Note, NotesDatabase } from '../types/note';
import { isElectron } from './storage';

const GIST_FILENAME = 'vector-notes-cloud-sync.json';
const LEGACY_GIST_FILENAME = 'doff-notes-cloud-sync.json';
const GIST_DESCRIPTION = 'Vector Notes - Private Encrypted & Local Notes Cloud Backup';

/**
 * Conflict-free 2-way merge between local and remote databases.
 * Keeps newest edits per note (by updatedAt), respects permanent delete tombstones,
 * and merges folders cleanly so no notes are ever silently lost.
 */
export function mergeDatabases(local: NotesDatabase, remote: NotesDatabase): NotesDatabase {
  const mergedPermanentDeletes: Record<string, number> = {
    ...(remote.permanentlyDeletedNoteIds || {}),
    ...(local.permanentlyDeletedNoteIds || {}),
  };

  const mergedDeletedFolders: Record<string, number> = {
    ...(remote.deletedFolderIds || {}),
    ...(local.deletedFolderIds || {}),
  };

  // 1. Merge Folders
  const folderMap = new Map<string, Folder>();
  for (const f of remote.folders || []) {
    if (!mergedDeletedFolders[f.id] || mergedDeletedFolders[f.id] < f.createdAt) {
      folderMap.set(f.id, f);
    }
  }
  for (const f of local.folders || []) {
    if (!mergedDeletedFolders[f.id] || mergedDeletedFolders[f.id] < f.createdAt) {
      const existing = folderMap.get(f.id);
      if (!existing || f.createdAt >= existing.createdAt) {
        folderMap.set(f.id, f);
      }
    }
  }

  // Ensure default 'Notes' folder always exists
  const mergedFolders = Array.from(folderMap.values());
  if (mergedFolders.length === 0) {
    mergedFolders.push({
      id: 'notes-default',
      name: 'Notes',
      parentId: null,
      isExpanded: true,
      createdAt: Date.now(),
      order: 0,
    });
  }

  // 2. Merge Notes by ID & updatedAt timestamp
  const noteMap = new Map<string, Note>();
  for (const n of remote.notes || []) {
    const deletedAt = mergedPermanentDeletes[n.id];
    if (deletedAt && deletedAt >= n.updatedAt) continue;
    noteMap.set(n.id, n);
  }

  for (const n of local.notes || []) {
    const deletedAt = mergedPermanentDeletes[n.id];
    if (deletedAt && deletedAt >= n.updatedAt) continue;

    const existing = noteMap.get(n.id);
    if (!existing) {
      noteMap.set(n.id, n);
    } else if (n.updatedAt > existing.updatedAt) {
      noteMap.set(n.id, n);
    } else if (n.updatedAt === existing.updatedAt && (n.contentHtml?.length || 0) >= (existing.contentHtml?.length || 0)) {
      noteMap.set(n.id, n);
    }
  }

  const mergedNotes = Array.from(noteMap.values());

  return {
    version: Math.max(local.version || 2, remote.version || 2),
    folders: mergedFolders,
    notes: mergedNotes,
    settings: {
      ...remote.settings,
      ...local.settings,
      lockVerifier: local.settings.lockVerifier || remote.settings?.lockVerifier || null,
      lockHint: local.settings.lockHint || remote.settings?.lockHint || '',
      cloudSync: local.settings.cloudSync,
      voiceTyping: local.settings.voiceTyping,
    },
    deletedFolderIds: mergedDeletedFolders,
    permanentlyDeletedNoteIds: mergedPermanentDeletes,
  };
}

export async function pickCloudSyncFolder(): Promise<string | null> {
  if (isElectron() && window.electronAPI?.pickCloudFolder) {
    return window.electronAPI.pickCloudFolder();
  }
  return null;
}

async function syncViaCloudFolder(
  localDb: NotesDatabase,
  cloudConfig: CloudSyncSettings
): Promise<{ mergedDb: NotesDatabase; gistId?: string }> {
  if (!cloudConfig.folderPath || !isElectron() || !window.electronAPI) {
    throw new Error('No cloud folder selected.');
  }

  const remoteDb = await window.electronAPI.cloudFolderRead(cloudConfig.folderPath);
  const merged = remoteDb && Array.isArray(remoteDb.notes) ? mergeDatabases(localDb, remoteDb) : localDb;

  // Strip local-only cloudSync credentials & Groq API key before writing to shared folder
  const safePayload: NotesDatabase = {
    ...merged,
    settings: {
      ...merged.settings,
      cloudSync: undefined,
      voiceTyping: undefined,
    },
  };

  const ok = await window.electronAPI.cloudFolderWrite(cloudConfig.folderPath, safePayload);
  if (!ok) {
    throw new Error('Could not write to cloud folder. Check permissions.');
  }

  return { mergedDb: merged };
}

async function findExistingVectorGist(token: string): Promise<string | null> {
  const res = await fetch('https://api.github.com/gists?per_page=30', {
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
    },
  });
  if (!res.ok) {
    throw new Error(`GitHub auth error (${res.status}). Check your token permissions.`);
  }
  const gists = (await res.json()) as Array<{ id: string; files: Record<string, unknown> }>;
  const found = gists.find(
    (g) => g.files && (GIST_FILENAME in g.files || LEGACY_GIST_FILENAME in g.files)
  );
  return found ? found.id : null;
}

async function syncViaGitHubGist(
  localDb: NotesDatabase,
  cloudConfig: CloudSyncSettings
): Promise<{ mergedDb: NotesDatabase; gistId: string }> {
  const token = cloudConfig.githubToken?.trim();
  if (!token) {
    throw new Error('GitHub Personal Access Token is required.');
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };

  let gistId = cloudConfig.gistId?.trim() || null;
  let remoteDb: NotesDatabase | null = null;

  if (!gistId) {
    gistId = await findExistingVectorGist(token);
  }

  if (gistId) {
    const getRes = await fetch(`https://api.github.com/gists/${gistId}`, {
      headers,
      cache: 'no-store',
    });
    if (getRes.ok) {
      const gistData = (await getRes.json()) as {
        files: Record<string, { content?: string; raw_url?: string; truncated?: boolean }>;
      };
      const fileEntry = gistData.files?.[GIST_FILENAME] || gistData.files?.[LEGACY_GIST_FILENAME];
      if (fileEntry) {
        let rawContent = fileEntry.content || '';
        if (fileEntry.truncated && fileEntry.raw_url) {
          const rawRes = await fetch(fileEntry.raw_url, { cache: 'no-store' });
          if (rawRes.ok) rawContent = await rawRes.text();
        }
        if (rawContent) {
          try {
            remoteDb = JSON.parse(rawContent) as NotesDatabase;
          } catch {}
        }
      }
    } else if (getRes.status === 404) {
      gistId = null;
    } else {
      throw new Error(`Failed to fetch GitHub Gist (${getRes.status})`);
    }
  }

  const merged = remoteDb && Array.isArray(remoteDb.notes) ? mergeDatabases(localDb, remoteDb) : localDb;

  // Never upload tokens or Groq API key inside the Gist payload!
  const safePayload: NotesDatabase = {
    ...merged,
    settings: {
      ...merged.settings,
      cloudSync: undefined,
      voiceTyping: undefined,
    },
  };

  const serialized = JSON.stringify(safePayload);

  if (gistId) {
    const patchRes = await fetch(`https://api.github.com/gists/${gistId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        description: GIST_DESCRIPTION,
        files: {
          [GIST_FILENAME]: { content: serialized },
        },
      }),
    });
    if (!patchRes.ok) {
      throw new Error(`Failed to update GitHub Cloud backup (${patchRes.status})`);
    }
  } else {
    const postRes = await fetch('https://api.github.com/gists', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        description: GIST_DESCRIPTION,
        public: false,
        files: {
          [GIST_FILENAME]: { content: serialized },
        },
      }),
    });
    if (!postRes.ok) {
      throw new Error(`Failed to create GitHub Cloud Gist (${postRes.status}). Make sure token has "gist" permission.`);
    }
    const created = (await postRes.json()) as { id: string };
    gistId = created.id;
  }

  return { mergedDb: merged, gistId };
}

export async function performCloudSync(
  localDb: NotesDatabase,
  cloudConfig: CloudSyncSettings
): Promise<{ mergedDb: NotesDatabase; gistId?: string }> {
  if (cloudConfig.provider === 'folder') {
    return syncViaCloudFolder(localDb, cloudConfig);
  }
  if (cloudConfig.provider === 'github') {
    return syncViaGitHubGist(localDb, cloudConfig);
  }
  throw new Error('Cloud sync is not enabled.');
}
