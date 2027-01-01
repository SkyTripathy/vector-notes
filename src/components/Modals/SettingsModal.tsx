import React, { useRef, useState, useEffect } from 'react';
import {
  Settings,
  X,
  Moon,
  Sun,
  Monitor,
  Download,
  Upload,
  ShieldCheck,
  Apple,
  Lock,
  Cloud,
  FolderSync,
  Github,
  RefreshCw,
  History,
  RotateCcw,
  CheckCircle2,
  HardDrive,
  ExternalLink,
  Info,
  ArrowUpCircle,
  Mic,
} from 'lucide-react';
import appIcon from '../../../resources/icon.png';
import { useNotes } from '../../context/NotesContext';
import { BackupSnapshotInfo, CloudProvider, ColorTheme, ThemeMode, UpdateCheckResult } from '../../types/note';
import {
  exportMarkdownFile,
  saveDatabase,
  exportAllToFolder,
  listBackups,
  restoreBackup,
  openExternalUrl,
  checkForAppUpdates,
  installAppUpdate,
  isElectron,
} from '../../services/storage';
import { pickCloudSyncFolder } from '../../services/cloudSync';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'general' | 'cloud' | 'backups' | 'export' | 'about';
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'general',
}) => {
  const {
    settings,
    setTheme,
    setColorTheme,
    folders,
    noteCounts,
    updateCloudSync,
    updateVoiceTyping,
    syncNow,
    isSyncing,
    applyDatabaseRestore,
    takeManualSnapshot,
    getCurrentDatabase,
    addToast,
  } = useNotes();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<'general' | 'cloud' | 'backups' | 'export' | 'about'>(initialTab);
  const [backups, setBackups] = useState<BackupSnapshotInfo[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);

  const cloud = settings.cloudSync || { provider: 'none', autoSync: true };
  const voiceTyping = settings.voiceTyping || { groqApiKey: '', language: 'auto', deviceId: '' };
  const [githubTokenInput, setGithubTokenInput] = useState(cloud.githubToken || '');
  const [groqKeyInput, setGroqKeyInput] = useState(voiceTyping.groqApiKey || '');
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [isTestingMic, setIsTestingMic] = useState(false);
  const [testMicLevel, setTestMicLevel] = useState(0);
  const testMicStreamRef = useRef<MediaStream | null>(null);
  const testMicCtxRef = useRef<AudioContext | null>(null);
  const testMicRafRef = useRef<number | null>(null);

  const stopTestMic = () => {
    if (testMicRafRef.current !== null) {
      cancelAnimationFrame(testMicRafRef.current);
      testMicRafRef.current = null;
    }
    if (testMicCtxRef.current) {
      testMicCtxRef.current.close().catch(() => {});
      testMicCtxRef.current = null;
    }
    if (testMicStreamRef.current) {
      testMicStreamRef.current.getTracks().forEach((t) => t.stop());
      testMicStreamRef.current = null;
    }
    setIsTestingMic(false);
    setTestMicLevel(0);
  };

  const refreshAudioDevices = async (requestLabels = false) => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      if (requestLabels && navigator.mediaDevices.getUserMedia) {
        try {
          const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          tempStream.getTracks().forEach((t) => t.stop());
        } catch {}
      }
      const all = await navigator.mediaDevices.enumerateDevices();
      setAudioDevices(all.filter((d) => d.kind === 'audioinput'));
    } catch {}
  };

  const handleToggleTestMic = async () => {
    if (isTestingMic) {
      stopTestMic();
      return;
    }
    try {
      const selectedId = settings.voiceTyping?.deviceId?.trim();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedId ? { deviceId: { exact: selectedId } } : true,
      });
      testMicStreamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      testMicCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      src.connect(analyser);

      const dataArr = new Uint8Array(analyser.frequencyBinCount);
      setIsTestingMic(true);
      const tick = () => {
        analyser.getByteFrequencyData(dataArr);
        let sum = 0;
        for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
        const avg = sum / dataArr.length;
        setTestMicLevel(Math.min(100, Math.round(Math.max(0, (avg - 4) / 55) * 100)));
        testMicRafRef.current = requestAnimationFrame(tick);
      };
      testMicRafRef.current = requestAnimationFrame(tick);
    } catch {
      stopTestMic();
      addToast({ type: 'error', message: 'Could not open selected microphone.' });
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === 'general') {
      void refreshAudioDevices(false);
    } else {
      stopTestMic();
    }
    return () => stopTestMic();
  }, [isOpen, activeTab]);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [downloadPercent, setDownloadPercent] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    const unsub = window.electronAPI?.onUpdateProgress?.((pct) => {
      setDownloadPercent(pct);
    });
    return () => {
      if (unsub) unsub();
    };
  }, [isOpen]);

  const handleCheckForUpdates = async () => {
    setCheckingUpdate(true);
    try {
      const res = await checkForAppUpdates();
      setUpdateInfo(res);
      if (res.error) {
        addToast({ type: 'error', message: `Update check failed: ${res.error}` });
      } else if (res.hasUpdate) {
        addToast({ type: 'info', message: `Update v${res.latestVersion} is ready to install!` });
      } else {
        addToast({ type: 'success', message: `You are running the latest version (v${res.currentVersion}).` });
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleDownloadAndInstallUpdate = async () => {
    if (!updateInfo?.downloadUrl) {
      if (updateInfo?.releaseUrl) openExternalUrl(updateInfo.releaseUrl);
      return;
    }
    setDownloadingUpdate(true);
    setDownloadPercent(0);
    const ok = await installAppUpdate(updateInfo.downloadUrl);
    if (!ok) {
      setDownloadingUpdate(false);
      addToast({ type: 'error', message: 'Could not download or launch installer.' });
    }
  };

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setGithubTokenInput(settings.cloudSync?.githubToken || '');
      setGroqKeyInput(settings.voiceTyping?.groqApiKey || '');
    }
  }, [isOpen, initialTab, settings.cloudSync?.githubToken, settings.voiceTyping?.groqApiKey]);

  const refreshBackups = async () => {
    setLoadingBackups(true);
    try {
      const list = await listBackups();
      setBackups(list);
    } finally {
      setLoadingBackups(false);
    }
  };

  useEffect(() => {
    if (isOpen && activeTab === 'backups') {
      refreshBackups();
    }
  }, [isOpen, activeTab]);

  if (!isOpen) return null;

  const handleExportFolderForAppleNotes = async () => {
    const ok = await exportAllToFolder(getCurrentDatabase());
    if (ok) {
      addToast({
        type: 'success',
        message: 'Exported Markdown folders for Apple Notes!',
      });
    }
  };

  const handleExportBackup = async () => {
    const backupData = {
      ...getCurrentDatabase(),
      exportedAt: new Date().toISOString(),
    };
    const ok = await exportMarkdownFile(
      JSON.stringify(backupData, null, 2),
      `vector-notes-backup-${new Date().toISOString().slice(0, 10)}.json`
    );
    if (ok) addToast({ type: 'success', message: 'JSON backup exported' });
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        if (typeof reader.result === 'string') {
          const parsed = JSON.parse(reader.result);
          if (parsed && Array.isArray(parsed.notes) && Array.isArray(parsed.folders)) {
            await takeManualSnapshot();
            await saveDatabase(parsed);
            applyDatabaseRestore(parsed);
            onClose();
          } else {
            addToast({ type: 'error', message: 'Invalid backup file format.' });
          }
        }
      } catch {
        addToast({ type: 'error', message: 'Failed to read backup file.' });
      }
    };
    reader.readAsText(file);
    if (e.target) e.target.value = '';
  };

  const handleRestoreSnapshot = async (filename: string) => {
    const restored = await restoreBackup(filename);
    if (restored) {
      applyDatabaseRestore(restored);
      onClose();
    } else {
      addToast({ type: 'error', message: 'Could not restore snapshot.' });
    }
  };

  const handlePickCloudFolder = async () => {
    const picked = await pickCloudSyncFolder();
    if (picked) {
      updateCloudSync({ provider: 'folder', folderPath: picked, autoSync: true });
      addToast({ type: 'success', message: 'Cloud folder connected! Syncing...' });
      setTimeout(() => syncNow(false), 150);
    }
  };

  const handleConnectGitHub = () => {
    if (!githubTokenInput.trim()) {
      addToast({ type: 'warning', message: 'Paste a GitHub Personal Access Token first.' });
      return;
    }
    updateCloudSync({
      provider: 'github',
      githubToken: githubTokenInput.trim(),
      autoSync: true,
    });
    addToast({ type: 'success', message: 'GitHub Cloud configured! Syncing...' });
    setTimeout(() => syncNow(false), 150);
  };

  const setProvider = (provider: CloudProvider) => {
    updateCloudSync({ provider });
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-box"
        onClick={(e) => e.stopPropagation()}
        style={{ width: '580px', maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Settings size={17} color="var(--accent)" />
            <span style={{ fontSize: '15px', fontWeight: 600 }}>Preferences</span>
          </div>
          <button type="button" className="icon-btn sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {/* Clean Tab Bar */}
        <div className="settings-tabs">
          <button
            type="button"
            className={`settings-tab ${activeTab === 'general' ? 'active' : ''}`}
            onClick={() => setActiveTab('general')}
          >
            <Sun size={13} />
            <span>General</span>
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === 'cloud' ? 'active' : ''}`}
            onClick={() => setActiveTab('cloud')}
          >
            <Cloud size={13} />
            <span>Cloud Sync</span>
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === 'backups' ? 'active' : ''}`}
            onClick={() => setActiveTab('backups')}
          >
            <History size={13} />
            <span>Backups & Recovery</span>
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === 'export' ? 'active' : ''}`}
            onClick={() => setActiveTab('export')}
          >
            <Apple size={13} />
            <span>Export</span>
          </button>
          <button
            type="button"
            className={`settings-tab ${activeTab === 'about' ? 'active' : ''}`}
            onClick={() => setActiveTab('about')}
          >
            <Info size={13} />
            <span>About</span>
          </button>
        </div>

        <div
          className="modal-body"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
            overflowY: 'auto',
            flex: 1,
          }}
        >
          {activeTab === 'general' && (
            <>
              <div>
                <div className="settings-label">APPEARANCE</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                  {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => {
                    const isSelected = settings.theme === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setTheme(mode)}
                        className={`theme-choice-card ${isSelected ? 'active' : ''}`}
                      >
                        {mode === 'light' && <Sun size={18} />}
                        {mode === 'dark' && <Moon size={18} />}
                        {mode === 'system' && <Monitor size={18} />}
                        <span style={{ textTransform: 'capitalize' }}>{mode}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="settings-label">COLOR THEME</div>
                <div className="color-theme-grid">
                  {(
                    [
                      { id: 'amber', label: 'Amber', swatch: '#b87d18' },
                      { id: 'ocean', label: 'Ocean', swatch: '#2f6f9f' },
                      { id: 'forest', label: 'Forest', swatch: '#3d7a5a' },
                      { id: 'lavender', label: 'Lavender', swatch: '#6d59a8' },
                      { id: 'rose', label: 'Rose', swatch: '#b0565c' },
                    ] as Array<{ id: ColorTheme; label: string; swatch: string }>
                  ).map((t) => {
                    const active = (settings.colorTheme || 'amber') === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setColorTheme(t.id)}
                        className={`color-theme-pill ${active ? 'active' : ''}`}
                      >
                        <span
                          className="color-theme-swatch"
                          style={{ backgroundColor: t.swatch }}
                        />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="settings-label">WORKSPACE OVERVIEW</div>
                <div className="stats-grid">
                  <div className="stats-card">
                    <div className="stats-num">{noteCounts.all}</div>
                    <div className="stats-sub">Active Notes</div>
                  </div>
                  <div className="stats-card">
                    <div className="stats-num">{folders.length}</div>
                    <div className="stats-sub">Folders</div>
                  </div>
                  <div className="stats-card">
                    <div className="stats-num">{noteCounts.trash}</div>
                    <div className="stats-sub">In Trash</div>
                  </div>
                </div>
              </div>

              <div>
                <div className="settings-label">VOICE TYPING (GROQ WHISPER)</div>
                <div className="settings-panel" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      <Mic size={14} color="var(--accent)" />
                      <span>Dictate straight into any note</span>
                    </div>
                    <button
                      type="button"
                      className="apple-btn-secondary"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '4px 10px', fontSize: '11.5px', flexShrink: 0 }}
                      onClick={() => openExternalUrl('https://console.groq.com/keys')}
                    >
                      <span>Get Free API Key</span>
                      <ExternalLink size={11} />
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                      type="password"
                      className="lock-input"
                      style={{ flex: 1, fontSize: '12px' }}
                      placeholder="Paste Groq API key (gsk_...)"
                      value={groqKeyInput}
                      onChange={(e) => setGroqKeyInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="apple-btn"
                      style={{ fontSize: '12px', padding: '6px 14px', flexShrink: 0 }}
                      onClick={() => {
                        updateVoiceTyping({ groqApiKey: groqKeyInput.trim() });
                        addToast({
                          type: 'success',
                          message: groqKeyInput.trim()
                            ? 'Groq API key saved! Click the Mic icon or press Ctrl+Shift+M.'
                            : 'Groq API key cleared.',
                        });
                      }}
                    >
                      Save
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                        Microphone Input
                      </span>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="apple-btn-secondary"
                          style={{ padding: '3px 8px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          onClick={() => void refreshAudioDevices(true)}
                          title="Refresh connected microphones"
                        >
                          <RefreshCw size={11} />
                          <span>Refresh</span>
                        </button>
                        <button
                          type="button"
                          className={isTestingMic ? 'apple-btn' : 'apple-btn-secondary'}
                          style={{ padding: '3px 9px', fontSize: '11px' }}
                          onClick={() => void handleToggleTestMic()}
                        >
                          {isTestingMic ? 'Stop Test' : 'Test Mic'}
                        </button>
                      </div>
                    </div>

                    <select
                      className="lock-input"
                      style={{ width: '100%', fontSize: '12px', padding: '5px 8px' }}
                      value={voiceTyping.deviceId || ''}
                      onChange={(e) => {
                        stopTestMic();
                        updateVoiceTyping({ deviceId: e.target.value });
                      }}
                    >
                      <option value="">System Default Microphone</option>
                      {audioDevices.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `Microphone ${i + 1}`}
                        </option>
                      ))}
                    </select>

                    {isTestingMic && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' }}>
                        <div
                          style={{
                            flex: 1,
                            height: '6px',
                            borderRadius: '99px',
                            background: 'var(--border-color)',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${testMicLevel}%`,
                              height: '100%',
                              background: testMicLevel > 8 ? '#22c55e' : 'var(--text-muted)',
                              transition: 'width 0.08s ease-out',
                            }}
                          />
                        </div>
                        <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', minWidth: '58px', textAlign: 'right' }}>
                          {testMicLevel > 8 ? 'Voice OK' : 'Silent...'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                    <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      Shortcut: <code>Ctrl+Shift+M</code> · Key stays local (never synced)
                    </span>
                    <select
                      className="lock-input"
                      style={{ fontSize: '11.5px', padding: '4px 8px' }}
                      value={voiceTyping.language || 'auto'}
                      onChange={(e) => updateVoiceTyping({ language: e.target.value })}
                    >
                      <option value="auto">Auto-detect</option>
                      <option value="en">English</option>
                      <option value="hi">Hindi</option>
                      <option value="es">Spanish</option>
                      <option value="fr">French</option>
                      <option value="de">German</option>
                      <option value="pt">Portuguese</option>
                      <option value="ja">Japanese</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="info-callout">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, color: 'var(--accent)' }}>
                  <ShieldCheck size={16} />
                  <span>Local-First Safety Guarantee</span>
                </div>
                <p style={{ marginTop: '6px' }}>
                  Your notes are saved atomically on this PC in <code>%APPDATA%\Vector Notes</code> with automatic snapshot backups every 5 minutes during edits. Locked notes are encrypted client-side with AES-256-GCM.
                </p>
              </div>
            </>
          )}

          {activeTab === 'cloud' && (
            <>
              <div className="settings-label">CHOOSE AN EASY CLOUD SYNC METHOD</div>

              <div style={{ display: 'grid', gridTemplateColumns: isElectron() ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setProvider('none')}
                  className={`theme-choice-card ${cloud.provider === 'none' ? 'active' : ''}`}
                >
                  <HardDrive size={17} />
                  <span>Local Only</span>
                </button>
                {isElectron() && (
                  <button
                    type="button"
                    onClick={() => setProvider('folder')}
                    className={`theme-choice-card ${cloud.provider === 'folder' ? 'active' : ''}`}
                  >
                    <FolderSync size={17} />
                    <span>Cloud Folder</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setProvider('github')}
                  className={`theme-choice-card ${cloud.provider === 'github' ? 'active' : ''}`}
                >
                  <Github size={17} />
                  <span>GitHub Cloud</span>
                </button>
              </div>

              {cloud.provider === 'none' && (
                <div className="settings-panel">
                  <div style={{ fontWeight: 600, fontSize: '13px', marginBottom: '6px' }}>
                    100% Offline Local Storage Active
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    Want automatic sync across devices? Pick either:
                  </p>
                  <ul style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.6, paddingLeft: '18px', marginTop: '6px' }}>
                    <li><strong>Cloud Folder (Easiest):</strong> Select your OneDrive, Google Drive Desktop, or Dropbox folder. Windows handles syncing in the background automatically!</li>
                    <li><strong>GitHub Cloud:</strong> Paste a GitHub token once to store a private secret Gist with full version history.</li>
                  </ul>
                </div>
              )}

              {cloud.provider === 'folder' && (
                <div className="settings-panel" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    Pick a folder inside <strong>OneDrive</strong>, <strong>Google Drive</strong>, or <strong>Dropbox</strong>. Vector Notes merges changes safely between devices (including images!).
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div className="cloud-path-box">
                      {cloud.folderPath || 'No folder selected yet'}
                    </div>
                    <button type="button" className="apple-btn" onClick={handlePickCloudFolder}>
                      Choose Folder
                    </button>
                  </div>
                </div>
              )}

              {cloud.provider === 'github' && (
                <div className="settings-panel" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    Syncs your notes privately to a <strong>Secret GitHub Gist</strong> on your own account (100% free, zero servers, automatic revision history).
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '8px 10px', borderRadius: '8px', backgroundColor: 'var(--bg-editor)', border: '1px solid var(--border-color)' }}>
                    <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      <strong>Step 1:</strong> Create a token with <code>gist</code> scope pre-selected
                    </span>
                    <button
                      type="button"
                      className="apple-btn-secondary"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 10px', fontSize: '11.5px', flexShrink: 0 }}
                      onClick={() => openExternalUrl('https://github.com/settings/tokens/new?scopes=gist&description=Vector+Notes+Cloud+Sync')}
                    >
                      <span>Open GitHub</span>
                      <ExternalLink size={12} />
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      <strong>Step 2:</strong> Paste your generated token below &amp; click Save
                    </span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        type="password"
                        className="lock-input"
                        style={{ flex: 1, fontSize: '12px' }}
                        placeholder="Paste GitHub Token (ghp_... or github_pat_...)"
                        value={githubTokenInput}
                        onChange={(e) => setGithubTokenInput(e.target.value)}
                      />
                      <button type="button" className="apple-btn" onClick={handleConnectGitHub}>
                        Save &amp; Sync
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {cloud.provider !== 'none' && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-notes-list)',
                  }}
                >
                  <div style={{ fontSize: '12px' }}>
                    <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {cloud.lastSyncStatus === 'error' ? (
                        <span style={{ color: '#ef4444' }}>Sync Error: {cloud.lastSyncError}</span>
                      ) : (
                        <>
                          <CheckCircle2 size={14} color="#22c55e" />
                          <span>
                            {cloud.lastSyncedAt
                              ? `Last synced ${new Date(cloud.lastSyncedAt).toLocaleTimeString()}`
                              : 'Ready to sync'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="apple-btn-secondary"
                    style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '5px 12px', fontSize: '12px' }}
                    onClick={() => syncNow(false)}
                    disabled={isSyncing}
                  >
                    <RefreshCw size={13} className={isSyncing ? 'spin' : ''} />
                    <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
                  </button>
                </div>
              )}
            </>
          )}

          {activeTab === 'backups' && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div className="settings-label" style={{ marginBottom: '2px' }}>
                    AUTOMATIC RECOVERY SNAPSHOTS
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                    Restore any previous state with 1 click if anything ever happens.
                  </div>
                </div>
                <button
                  type="button"
                  className="apple-btn"
                  style={{ fontSize: '12px', padding: '6px 12px' }}
                  onClick={async () => {
                    await takeManualSnapshot();
                    refreshBackups();
                  }}
                >
                  + Snapshot Now
                </button>
              </div>

              <div className="backup-list">
                {loadingBackups ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                    Scanning local snapshots...
                  </div>
                ) : backups.length === 0 ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                    No snapshots yet — click "+ Snapshot Now" or continue editing and automatic snapshots will appear here.
                  </div>
                ) : (
                  backups.map((b) => (
                    <div key={b.filename} className="backup-row">
                      <div>
                        <div style={{ fontSize: '12.5px', fontWeight: 600 }}>
                          {new Date(b.createdAt).toLocaleString()}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {b.noteCount} notes • {formatBytes(b.sizeBytes)}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="apple-btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '5px 10px', fontSize: '11.5px' }}
                        onClick={() => handleRestoreSnapshot(b.filename)}
                      >
                        <RotateCcw size={12} />
                        <span>Restore</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {activeTab === 'export' && (
            <>
              <div className="settings-panel" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  Export all folders and notes as clean Markdown (<code>.md</code>) files ready for native import into <strong>Apple Notes on Mac</strong> (<em>File &gt; Import to Notes...</em>).
                </div>

                <button
                  type="button"
                  className="apple-btn"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '9px 14px' }}
                  onClick={handleExportFolderForAppleNotes}
                >
                  <Apple size={15} />
                  <span>Export Notes Folder (for Apple Notes / Mac)</span>
                </button>

                <div style={{ display: 'flex', gap: '8px', paddingTop: '4px' }}>
                  <button
                    type="button"
                    className="apple-btn-secondary"
                    style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '12px' }}
                    onClick={handleExportBackup}
                  >
                    <Download size={14} />
                    <span>Export Backup (.json)</span>
                  </button>
                  <button
                    type="button"
                    className="apple-btn-secondary"
                    style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '12px' }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={14} />
                    <span>Import Backup (.json)</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json"
                    style={{ display: 'none' }}
                    onChange={handleImportBackup}
                  />
                </div>
              </div>

              <div className="info-callout">
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                  <Lock size={13} color="var(--accent)" />
                  <span>Locked notes remain AES-256 encrypted inside JSON backups.</span>
                </div>
              </div>
            </>
          )}

          {activeTab === 'about' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '16px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bg-notes-list)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <img
                  src={appIcon}
                  alt="Vector Notes"
                  style={{ width: '50px', height: '50px', borderRadius: '12px', objectFit: 'contain', flexShrink: 0 }}
                />
                <div>
                  <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Vector Notes <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--accent)', marginLeft: '6px' }}>v2.3.1</span>
                  </div>
                  <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: '3px', lineHeight: 1.45 }}>
                    A calm, local-first Apple Notes alternative crafted for Windows — fast, reliable, encrypted, and cloud-ready.
                  </div>
                </div>
              </div>

              {/* Built-in GitHub Release Updater */}
              <div className="settings-panel" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <ArrowUpCircle size={15} color="var(--accent)" />
                      <span>Software Updates</span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {updateInfo
                        ? updateInfo.error
                          ? `Could not check GitHub: ${updateInfo.error}`
                          : updateInfo.hasUpdate
                          ? `New version v${updateInfo.latestVersion} available (current v${updateInfo.currentVersion})`
                          : `Up to date — v${updateInfo.currentVersion} is the latest release`
                        : 'Check GitHub Releases for newer builds.'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="apple-btn-secondary"
                    style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', flexShrink: 0 }}
                    onClick={handleCheckForUpdates}
                    disabled={checkingUpdate || downloadingUpdate}
                  >
                    <RefreshCw size={13} className={checkingUpdate ? 'spin' : ''} />
                    <span>{checkingUpdate ? 'Checking...' : 'Check for Updates'}</span>
                  </button>
                </div>

                {updateInfo?.hasUpdate && (
                  <div
                    style={{
                      marginTop: '4px',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--accent-light)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {updateInfo.releaseName || `Vector Notes v${updateInfo.latestVersion}`}
                    </div>
                    {updateInfo.releaseNotes && (
                      <div
                        style={{
                          fontSize: '11.5px',
                          color: 'var(--text-secondary)',
                          maxHeight: '80px',
                          overflowY: 'auto',
                          whiteSpace: 'pre-wrap',
                          lineHeight: 1.45,
                        }}
                      >
                        {updateInfo.releaseNotes}
                      </div>
                    )}
                    {downloadingUpdate ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>
                          Downloading installer... {downloadPercent}%
                        </div>
                        <div style={{ width: '100%', height: '6px', borderRadius: '99px', background: 'var(--border-color)', overflow: 'hidden' }}>
                          <div style={{ width: `${downloadPercent}%`, height: '100%', background: 'var(--accent)', transition: 'width 0.15s' }} />
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          className="apple-btn"
                          style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}
                          onClick={handleDownloadAndInstallUpdate}
                        >
                          <Download size={13} />
                          <span>{updateInfo.downloadUrl ? 'Download & Install Update' : 'Open Release Page'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="settings-panel" style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Core Highlights</div>
                <ul style={{ paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <li><strong>Zero-Data-Loss Engine:</strong> Synchronous close-flush + atomic disk writes &amp; 30 recovery snapshots.</li>
                  <li><strong>Calm Editorial Workspace:</strong> Eye-friendly Warm Paper &amp; Soft Graphite themes with bundled Inter typography.</li>
                  <li><strong>Effortless Organization:</strong> Drag notes onto folders, nested subfolders, inline <code>#tag</code> cloud &amp; <code>Ctrl+K</code> palette.</li>
                  <li><strong>Flexible Cloud Sync &amp; Privacy:</strong> Sync via Cloud Folder or Secret GitHub Gist; AES-256-GCM note locking.</li>
                </ul>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="apple-btn-secondary"
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '12px' }}
                  onClick={() => openExternalUrl('https://github.com/SkyTripathy/vector-notes')}
                >
                  <Github size={14} />
                  <span>GitHub Repository</span>
                  <ExternalLink size={11} />
                </button>
                <button
                  type="button"
                  className="apple-btn-secondary"
                  style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '12px' }}
                  onClick={() => openExternalUrl('https://github.com/SkyTripathy/vector-notes/releases')}
                >
                  <Download size={14} />
                  <span>Release History</span>
                  <ExternalLink size={11} />
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>
              Vector Notes
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              v2.3.1 • Reliable Local + Cloud
            </span>
          </div>
          <button type="button" className="apple-btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
