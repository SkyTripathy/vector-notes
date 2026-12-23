export interface EncryptedPayload {
  ciphertext: string; // base64
  iv: string; // base64
  salt: string; // base64
}

export interface Folder {
  id: string;
  name: string;
  parentId?: string | null;
  isExpanded?: boolean;
  createdAt: number;
  order: number;
}

export interface Note {
  id: string;
  folderId: string;
  title: string;
  snippet: string;
  contentHtml: string;
  isPinned: boolean;
  isDeleted: boolean;
  deletedAt: number | null;
  isLocked: boolean;
  encryptedPayload?: EncryptedPayload | null;
  tags: string[];
  thumbnail?: string | null;
  createdAt: number;
  updatedAt: number;
}

export type NoteSortBy = 'updatedAt' | 'createdAt' | 'title';
export type SortDirection = 'desc' | 'asc';
export type ViewMode = 'list' | 'gallery';
export type ThemeMode = 'light' | 'dark' | 'system';
export type ColorTheme = 'amber' | 'ocean' | 'forest' | 'lavender' | 'rose';

export type CloudProvider = 'none' | 'folder' | 'github';

export interface CloudSyncSettings {
  provider: CloudProvider;
  folderPath?: string;
  githubToken?: string;
  gistId?: string;
  autoSync?: boolean;
  lastSyncedAt?: number | null;
  lastSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncError?: string | null;
}

export type SidebarSelection =
  | { type: 'all' }
  | { type: 'pinned' }
  | { type: 'quick-notes' }
  | { type: 'folder'; folderId: string }
  | { type: 'tag'; tag: string }
  | { type: 'trash' };

export interface VoiceTypingSettings {
  groqApiKey?: string;
  language?: string;
  deviceId?: string;
}

export interface AppSettings {
  theme: ThemeMode;
  colorTheme?: ColorTheme;
  sortBy: NoteSortBy;
  sortDirection: SortDirection;
  viewMode: ViewMode;
  lockVerifier?: EncryptedPayload | null;
  lockHint?: string;
  cloudSync?: CloudSyncSettings;
  voiceTyping?: VoiceTypingSettings;
  lastActiveNoteId?: string | null;
  lastSidebarSelection?: SidebarSelection | null;
}

export interface NotesDatabase {
  version: number;
  folders: Folder[];
  notes: Note[];
  settings: AppSettings;
  deletedFolderIds?: Record<string, number>;
  permanentlyDeletedNoteIds?: Record<string, number>;
}

export interface BackupSnapshotInfo {
  filename: string;
  createdAt: number;
  noteCount: number;
  sizeBytes: number;
}

export interface LinkMetadata {
  url: string;
  title: string;
  description?: string;
  image?: string | null;
  domain: string;
  videoId?: string | null;
}

export interface ToastMessage {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseName?: string;
  releaseNotes?: string;
  downloadUrl?: string | null;
  releaseUrl?: string;
  error?: string;
}

