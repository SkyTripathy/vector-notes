import React, { useState, useRef, useEffect } from 'react';
import {
  SquarePen,
  Trash2,
  Lock,
  Type,
  RotateCcw,
  Download,
  Printer,
  Copy,
  Check,
  Table as TableIcon,
  CheckSquare,
  Image as ImageIcon,
  Columns2,
  Maximize2,
  Minimize2,
  Pin,
  Search,
  Cloud,
  RefreshCw,
  Plus,
  MoreHorizontal,
  Video,
  Code,
  Minus,
  Sun,
  Moon,
  Folder as FolderIcon,
  ChevronDown,
  Zap,
  Mic,
  Square,
} from 'lucide-react';
import { useNotes } from '../../context/NotesContext';
import { exportPdf, exportMarkdownFile } from '../../services/storage';
import { htmlToMarkdown } from '../../utils/formatters';

interface EditorToolbarProps {
  isRichToolbarOpen: boolean;
  onToggleRichToolbar: () => void;
  onOpenLockModal: (noteId: string) => void;
  onOpenCommandPalette: () => void;
  onConfirmPermanentDelete: (noteId: string) => void;
  onInsertTable?: () => void;
  onInsertChecklist?: () => void;
  onInsertImage?: () => void;
  onInsertLinkCard?: () => void;
  onInsertCodeBlock?: () => void;
  onInsertDivider?: () => void;
  isRecordingVoice?: boolean;
  isTranscribingVoice?: boolean;
  recordingSeconds?: number;
  audioLevel?: number;
  onToggleVoiceTyping?: () => void;
}

export const EditorToolbar: React.FC<EditorToolbarProps> = ({
  isRichToolbarOpen,
  onToggleRichToolbar,
  onOpenLockModal,
  onOpenCommandPalette,
  onConfirmPermanentDelete,
  onInsertTable,
  onInsertChecklist,
  onInsertImage,
  onInsertLinkCard,
  onInsertCodeBlock,
  onInsertDivider,
  isRecordingVoice,
  isTranscribingVoice,
  recordingSeconds = 0,
  audioLevel = 0,
  onToggleVoiceTyping,
}) => {
  const {
    activeNote,
    folders,
    createNote,
    deleteNote,
    restoreNote,
    togglePin,
    duplicateNote,
    moveNoteToFolder,
    unlockedNotes,
    isNotesListOpen,
    isFocusMode,
    toggleNotesList,
    toggleFocusMode,
    settings,
    setTheme,
    isSyncing,
    syncNow,
    addToast,
  } = useNotes();

  const isDarkActive =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const [openMenu, setOpenMenu] = useState<'none' | 'insert' | 'more' | 'folder'>('none');
  const [copied, setCopied] = useState(false);
  const insertRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const folderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (
        (!insertRef.current || !insertRef.current.contains(e.target as Node)) &&
        (!moreRef.current || !moreRef.current.contains(e.target as Node)) &&
        (!folderRef.current || !folderRef.current.contains(e.target as Node))
      ) {
        setOpenMenu('none');
      }
    };
    if (openMenu !== 'none') document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [openMenu]);

  const isTrash = activeNote?.isDeleted;
  const cloudEnabled = settings.cloudSync?.provider && settings.cloudSync.provider !== 'none';
  const currentFolderName = activeNote
    ? activeNote.folderId === 'quick-notes'
      ? 'Quick Notes'
      : folders.find((f) => f.id === activeNote.folderId)?.name || 'Notes'
    : '';

  const handleExportPdf = async () => {
    if (!activeNote) return;
    const content = unlockedNotes[activeNote.id] ?? activeNote.contentHtml;
    const ok = await exportPdf(content, activeNote.title || 'Note');
    setOpenMenu('none');
    if (ok) addToast({ type: 'success', message: 'PDF exported' });
  };

  const handleExportMarkdown = async () => {
    if (!activeNote) return;
    const content = unlockedNotes[activeNote.id] ?? activeNote.contentHtml;
    const md = htmlToMarkdown(content);
    const ok = await exportMarkdownFile(md, activeNote.title || 'Note');
    setOpenMenu('none');
    if (ok) addToast({ type: 'success', message: 'Markdown exported' });
  };

  const handleCopyText = async () => {
    if (!activeNote) return;
    const content = unlockedNotes[activeNote.id] ?? activeNote.contentHtml;
    const div = document.createElement('div');
    div.innerHTML = content;
    await navigator.clipboard.writeText(div.innerText || '');
    setCopied(true);
    addToast({ type: 'success', message: 'Copied plain text' });
    setTimeout(() => setCopied(false), 1800);
    setOpenMenu('none');
  };

  return (
    <div className="editor-toolbar titlebar-drag">
      {/* Left: Minimal View Controls + Subtle Folder Breadcrumb */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0 }} className="no-drag">
        {!isNotesListOpen && !isFocusMode && (
          <button
            type="button"
            className="icon-btn sm"
            onClick={toggleNotesList}
            title="Show Notes List (Ctrl+Shift+L)"
            style={{ color: 'var(--accent)' }}
          >
            <Columns2 size={15} />
          </button>
        )}

        <button
          type="button"
          className={`icon-btn sm ${isFocusMode ? 'active' : ''}`}
          onClick={toggleFocusMode}
          title={isFocusMode ? 'Exit Focus Mode (Esc)' : 'Focus Mode (Ctrl+Shift+F)'}
          style={isFocusMode ? { backgroundColor: 'var(--accent)', color: '#ffffff' } : {}}
        >
          {isFocusMode ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>

        {(!isNotesListOpen || isFocusMode) && (
          <button
            type="button"
            className="icon-btn sm"
            onClick={() => createNote()}
            title="New Note (Ctrl+N)"
          >
            <SquarePen size={15} />
          </button>
        )}

        {activeNote && !isTrash && (
          <div ref={folderRef} style={{ position: 'relative' }}>
            <button
              type="button"
              className="toolbar-folder-pill"
              onClick={() => setOpenMenu(openMenu === 'folder' ? 'none' : 'folder')}
              title="Move note to another folder"
            >
              {activeNote.folderId === 'quick-notes' ? (
                <Zap size={12} color="#8b5cf6" />
              ) : (
                <FolderIcon size={12} color="var(--accent)" />
              )}
              <span>{currentFolderName}</span>
              <ChevronDown size={11} color="var(--text-muted)" />
            </button>

            {openMenu === 'folder' && (
              <div
                className="dropdown-popover"
                style={{ left: 0, top: '30px', minWidth: '185px', maxHeight: '260px', overflowY: 'auto' }}
              >
                <div style={{ padding: '4px 8px', fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)' }}>
                  MOVE NOTE TO
                </div>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    moveNoteToFolder(activeNote.id, 'quick-notes');
                    setOpenMenu('none');
                  }}
                >
                  <Zap size={13} color="#8b5cf6" />
                  <span style={{ flex: 1 }}>Quick Notes</span>
                  {activeNote.folderId === 'quick-notes' && <Check size={13} color="var(--accent)" />}
                </button>
                <div className="dropdown-sep" />
                {folders.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      moveNoteToFolder(activeNote.id, f.id);
                      setOpenMenu('none');
                    }}
                  >
                    <FolderIcon size={13} color="var(--accent)" />
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {f.name}
                    </span>
                    {activeNote.folderId === f.id && <Check size={13} color="var(--accent)" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Calm, Minimal Action Cluster */}
      <div className="editor-toolbar-actions no-drag">
        {cloudEnabled && (
          <button
            type="button"
            className="icon-btn sm"
            onClick={() => syncNow(false)}
            title="Sync to Cloud (Ctrl+S)"
          >
            {isSyncing ? (
              <RefreshCw size={14} className="spin" color="var(--accent)" />
            ) : (
              <Cloud size={14} color="var(--accent)" />
            )}
          </button>
        )}

        <button
          type="button"
          className="icon-btn sm"
          onClick={onOpenCommandPalette}
          title="Quick Find & Commands (Ctrl+K)"
        >
          <Search size={14} />
        </button>

        <button
          type="button"
          className="icon-btn sm"
          onClick={() => setTheme(isDarkActive ? 'light' : 'dark')}
          title={isDarkActive ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {isDarkActive ? <Sun size={14} /> : <Moon size={14} />}
        </button>

        {isTrash && activeNote ? (
          <>
            <button
              type="button"
              className="apple-btn-secondary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 10px',
                fontSize: '12px',
              }}
              onClick={() => restoreNote(activeNote.id)}
            >
              <RotateCcw size={12} />
              <span>Restore</span>
            </button>
            <button
              type="button"
              className="apple-btn"
              style={{
                backgroundColor: '#ef4444',
                padding: '4px 10px',
                fontSize: '12px',
              }}
              onClick={() => onConfirmPermanentDelete(activeNote.id)}
            >
              Delete Forever
            </button>
          </>
        ) : (
          activeNote && (
            <>
              {onToggleVoiceTyping && (
                <button
                  type="button"
                  className={isRecordingVoice ? 'voice-record-pill' : 'icon-btn sm'}
                  onClick={onToggleVoiceTyping}
                  disabled={isTranscribingVoice}
                  title={
                    isRecordingVoice
                      ? 'Stop Recording & Transcribe (Ctrl+Shift+M)'
                      : isTranscribingVoice
                      ? 'Transcribing speech...'
                      : 'Voice Typing (Ctrl+Shift+M)'
                  }
                >
                  {isTranscribingVoice ? (
                    <RefreshCw size={14} className="spin" color="var(--accent)" />
                  ) : isRecordingVoice ? (
                    <>
                      <span className="voice-pulse-dot" />
                      <span className="voice-mini-bars" aria-hidden="true">
                        {[0.55, 1.0, 0.7].map((w, i) => (
                          <span
                            key={i}
                            className="voice-mini-bar"
                            style={{ height: `${Math.max(3, Math.round(3 + audioLevel * 10 * w))}px` }}
                          />
                        ))}
                      </span>
                      <span style={{ fontSize: '11px', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                        {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}
                      </span>
                      <Square size={10} fill="currentColor" />
                    </>
                  ) : (
                    <Mic size={14} />
                  )}
                </button>
              )}

              <button
                type="button"
                className={`icon-btn sm ${isRichToolbarOpen ? 'active' : ''}`}
                onClick={onToggleRichToolbar}
                title="Formatting Bar (Aa)"
              >
                <Type size={15} />
              </button>

              {/* Unified "+ Insert" Menu */}
              <div ref={insertRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  className={`icon-btn sm ${openMenu === 'insert' ? 'active' : ''}`}
                  onClick={() => setOpenMenu(openMenu === 'insert' ? 'none' : 'insert')}
                  title='Insert Block (or type "/" in editor)'
                >
                  <Plus size={15} />
                </button>

                {openMenu === 'insert' && (
                  <div className="dropdown-popover" style={{ right: 0, top: '34px', minWidth: '205px' }}>
                    {onInsertChecklist && (
                      <button
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          onInsertChecklist();
                          setOpenMenu('none');
                        }}
                      >
                        <CheckSquare size={14} color="var(--accent)" />
                        <span>Checklist</span>
                      </button>
                    )}
                    {onInsertTable && (
                      <button
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          onInsertTable();
                          setOpenMenu('none');
                        }}
                      >
                        <TableIcon size={14} color="var(--accent)" />
                        <span>Table</span>
                      </button>
                    )}
                    {onInsertImage && (
                      <button
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          onInsertImage();
                          setOpenMenu('none');
                        }}
                      >
                        <ImageIcon size={14} color="var(--accent)" />
                        <span>Image</span>
                      </button>
                    )}
                    {onInsertLinkCard && (
                      <button
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          onInsertLinkCard();
                          setOpenMenu('none');
                        }}
                      >
                        <Video size={14} color="var(--accent)" />
                        <span>YouTube / Link Card</span>
                      </button>
                    )}
                    {onInsertCodeBlock && (
                      <button
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          onInsertCodeBlock();
                          setOpenMenu('none');
                        }}
                      >
                        <Code size={14} />
                        <span>Code Block</span>
                      </button>
                    )}
                    {onInsertDivider && (
                      <button
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          onInsertDivider();
                          setOpenMenu('none');
                        }}
                      >
                        <Minus size={14} />
                        <span>Divider</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                className={`icon-btn sm ${activeNote.isLocked ? 'active' : ''}`}
                onClick={() => onOpenLockModal(activeNote.id)}
                title={activeNote.isLocked ? 'Locked Note Settings' : 'Lock Note'}
              >
                <Lock size={14} color={activeNote.isLocked ? 'var(--accent)' : undefined} />
              </button>

              {/* Unified "..." Note Actions Menu */}
              <div ref={moreRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  className={`icon-btn sm ${openMenu === 'more' ? 'active' : ''}`}
                  onClick={() => setOpenMenu(openMenu === 'more' ? 'none' : 'more')}
                  title="More Note Actions"
                >
                  <MoreHorizontal size={15} />
                </button>

                {openMenu === 'more' && (
                  <div className="dropdown-popover" style={{ right: 0, top: '34px', minWidth: '205px' }}>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        togglePin(activeNote.id);
                        setOpenMenu('none');
                      }}
                    >
                      <Pin size={14} color={activeNote.isPinned ? 'var(--accent)' : undefined} />
                      <span>{activeNote.isPinned ? 'Unpin Note' : 'Pin to Top'}</span>
                    </button>
                    {!activeNote.isLocked && (
                      <button
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          duplicateNote(activeNote.id);
                          setOpenMenu('none');
                        }}
                      >
                        <Copy size={14} />
                        <span>Duplicate Note</span>
                      </button>
                    )}
                    <div className="dropdown-sep" />
                    <button type="button" className="dropdown-item" onClick={handleExportPdf}>
                      <Printer size={14} />
                      <span>Export PDF</span>
                    </button>
                    <button type="button" className="dropdown-item" onClick={handleExportMarkdown}>
                      <Download size={14} />
                      <span>Export Markdown (.md)</span>
                    </button>
                    <button type="button" className="dropdown-item" onClick={handleCopyText}>
                      {copied ? <Check size={14} color="#22c55e" /> : <Copy size={14} />}
                      <span>{copied ? 'Copied!' : 'Copy Plain Text'}</span>
                    </button>
                    <div className="dropdown-sep" />
                    <button
                      type="button"
                      className="dropdown-item danger"
                      onClick={() => {
                        deleteNote(activeNote.id);
                        setOpenMenu('none');
                      }}
                    >
                      <Trash2 size={14} />
                      <span>Move to Trash</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
};
