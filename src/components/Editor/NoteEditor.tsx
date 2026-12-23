import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useEditor, EditorContent, BubbleMenu } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import { ResizableImage } from './extensions/ResizableImage';
import { LinkCard, extractYouTubeVideoId, extractDomain } from './extensions/LinkCard';
import { TrailingNode } from './extensions/TrailingNode';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Lock,
  FileText,
  AlertTriangle,
  KeyRound,
  Eye,
  EyeOff,
  Plus,
  Hash,
  X,
  Check,
  Loader2,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Highlighter,
  Code,
  Heading1,
  Heading2,
  Link as LinkIcon,
} from 'lucide-react';

import { useNotes } from '../../context/NotesContext';
import { EditorToolbar } from './EditorToolbar';
import { RichTextToolbar } from './RichTextToolbar';
import { SlashMenu } from './SlashMenu';
import { formatEditorHeaderDate } from '../../utils/formatters';
import { ErrorBoundary } from '../ErrorBoundary';
import { fetchLinkMetadata, openExternalUrl, saveMediaAttachment, transcribeVoiceAudio } from '../../services/storage';

interface NoteEditorProps {
  onOpenLockModal: (noteId: string) => void;
  onOpenCommandPalette: () => void;
  onConfirmPermanentDelete: (noteId: string) => void;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  onOpenLockModal,
  onOpenCommandPalette,
  onConfirmPermanentDelete,
}) => {
  const {
    activeNote,
    createNote,
    updateNoteContent,
    unlockedNotes,
    unlockNote,
    settings,
    restoreNote,
    addTagToNote,
    removeTagFromNote,
    setSidebarSelection,
    isFocusMode,
    saveStatus,
    registerFlushEditor,
    addToast,
  } = useNotes();

  // Collapsed by default for a clean Apple Notes canvas — BubbleMenu + Slash Menu handle formatting!
  const [isRichToolbarOpen, setIsRichToolbarOpen] = useState(false);
  const [isAddingTag, setIsAddingTag] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');
  const [unlockPassword, setUnlockPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [isUnlocking, setIsUnlocking] = useState(false);

  // Slash Menu state
  const [slashState, setSlashState] = useState<{
    open: boolean;
    query: string;
    position: { top: number; left: number };
  }>({ open: false, query: '', position: { top: 0, left: 0 } });

  // Inline URL modal state (for BubbleMenu link or /card slash item)
  const [urlPromptMode, setUrlPromptMode] = useState<'none' | 'link' | 'card'>('none');
  const [urlPromptValue, setUrlPromptValue] = useState('');
  const [isLoadingUrlCard, setIsLoadingUrlCard] = useState(false);

  // Voice Typing (Groq Whisper) state
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isTranscribingVoice, setIsTranscribingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const cancelVoiceRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorWrapperRef = useRef<HTMLDivElement>(null);
  const activeNoteRef = useRef(activeNote);
  activeNoteRef.current = activeNote;

  const isSettingContentRef = useRef(false);
  const loadedStateKeyRef = useRef<string | null>(null);
  const loadedBaselineRef = useRef<{ noteId: string; html: string } | null>(null);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyPayloadRef = useRef<{ noteId: string; html: string } | null>(null);
  const editorInstanceRef = useRef<any>(null);

  const isNoteLocked = Boolean(activeNote?.isLocked && !unlockedNotes[activeNote.id]);

  const flushNow = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    if (dirtyPayloadRef.current) {
      const { noteId, html } = dirtyPayloadRef.current;
      dirtyPayloadRef.current = null;
      if (loadedBaselineRef.current && loadedBaselineRef.current.noteId === noteId) {
        loadedBaselineRef.current.html = html;
      }
      updateNoteContent(noteId, html);
      return;
    }
    const ed = editorInstanceRef.current;
    const baseline = loadedBaselineRef.current;
    if (ed && !ed.isDestroyed && baseline && !isSettingContentRef.current) {
      const currentHtml = ed.getHTML();
      if (currentHtml && currentHtml !== baseline.html) {
        baseline.html = currentHtml;
        updateNoteContent(baseline.noteId, currentHtml);
      }
    }
  }, [updateNoteContent]);

  useEffect(() => {
    registerFlushEditor(flushNow);
    return () => {
      flushNow();
      registerFlushEditor(null);
    };
  }, [registerFlushEditor, flushNow]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3],
        },
      }),
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
      Table.configure({
        resizable: true,
      }),
      TableRow,
      TableHeader,
      TableCell,
      ResizableImage.configure({
        inline: false,
        allowBase64: true,
      }),
      LinkCard,
      TrailingNode,
      Underline,
      Highlight.configure({
        multicolor: false,
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
      }),
      Placeholder.configure({
        placeholder: 'Start writing, or type "/" for blocks...',
      }),
    ],
    editorProps: {
      handleClick: (_view, _pos, event) => {
        const target = event.target as HTMLElement | null;
        const anchor = target?.closest('a');
        if (anchor) {
          const href = anchor.getAttribute('href');
          if (href && (href.startsWith('http://') || href.startsWith('https://'))) {
            event.preventDefault();
            openExternalUrl(href);
            return true;
          }
        }
        return false;
      },
      handlePaste: (view, event) => {
        const items = event.clipboardData?.items;
        if (items) {
          for (let i = 0; i < items.length; i++) {
            if (items[i].type.startsWith('image/')) {
              const file = items[i].getAsFile();
              if (file) {
                event.preventDefault();
                const reader = new FileReader();
                reader.onload = async () => {
                  if (typeof reader.result === 'string') {
                    const savedSrc = await saveMediaAttachment(reader.result);
                    const imgNode = view.state.schema.nodes.image.create({
                      src: savedSrc,
                      width: '100%',
                      alignment: 'center',
                    });
                    const tr = view.state.tr.replaceSelectionWith(imgNode);
                    view.dispatch(tr);
                  }
                };
                reader.readAsDataURL(file);
                return true;
              }
            }
          }
        }

        const text = event.clipboardData?.getData('text/plain')?.trim();
        if (text && /^https?:\/\/\S+$/i.test(text)) {
          const ytId = extractYouTubeVideoId(text);
          const { $from } = view.state.selection;
          const currentLineIsEmpty = $from.parent.textContent.trim().length === 0;

          if (ytId || currentLineIsEmpty) {
            event.preventDefault();
            const domain = extractDomain(text);
            const cardNode = view.state.schema.nodes.linkCard.create({
              url: text,
              videoId: ytId,
              domain: ytId ? 'youtube.com' : domain,
              title: ytId ? 'YouTube Video' : domain,
              description: text,
              image: ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null,
            });

            const tr = view.state.tr.replaceSelectionWith(cardNode);
            view.dispatch(tr);

            fetchLinkMetadata(text)
              .then((meta) => {
                if (!view || view.isDestroyed) return;
                view.state.doc.descendants((node, pos) => {
                  if (node.type.name === 'linkCard' && node.attrs.url === text) {
                    const updateTr = view.state.tr.setNodeMarkup(pos, undefined, {
                      ...node.attrs,
                      title: meta.title || node.attrs.title,
                      description: meta.description || node.attrs.description,
                      image: meta.image || node.attrs.image,
                      domain: meta.domain || node.attrs.domain,
                      videoId: meta.videoId || node.attrs.videoId,
                    });
                    updateTr.setMeta('addToHistory', false);
                    view.dispatch(updateTr);
                    return false;
                  }
                  return true;
                });
              })
              .catch(() => {});

            return true;
          }
        }

        return false;
      },
    },
    content: activeNote ? (unlockedNotes[activeNote.id] ?? activeNote.contentHtml ?? '') : '',
    onSelectionUpdate: ({ editor: ed }) => {
      // Detect "/command" trigger cleanly near cursor
      const { selection } = ed.state;
      if (!selection.empty) {
        if (slashState.open) setSlashState((s) => ({ ...s, open: false }));
        return;
      }

      const { from } = selection;
      const textBefore = ed.state.doc.textBetween(Math.max(0, from - 24), from, '\n');
      const match = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9]*)$/);
      if (match) {
        try {
          const coords = ed.view.coordsAtPos(from);
          const wrapperRect = editorWrapperRef.current?.getBoundingClientRect();
          if (wrapperRect) {
            const top = Math.min(wrapperRect.height - 260, Math.max(56, coords.bottom - wrapperRect.top + 8));
            const left = Math.min(wrapperRect.width - 260, Math.max(24, coords.left - wrapperRect.left));
            setSlashState({
              open: true,
              query: match[1] || '',
              position: { top, left },
            });
            return;
          }
        } catch {}
      }

      if (slashState.open) {
        setSlashState((s) => ({ ...s, open: false }));
      }
    },
    onUpdate: ({ editor: ed }) => {
      if (isSettingContentRef.current) return;
      const currentNote = activeNoteRef.current;
      const baseline = loadedBaselineRef.current;
      if (!currentNote || !baseline || baseline.noteId !== currentNote.id) return;

      const html = ed.getHTML();
      dirtyPayloadRef.current = { noteId: currentNote.id, html };

      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = setTimeout(() => {
        if (dirtyPayloadRef.current && dirtyPayloadRef.current.noteId === currentNote.id) {
          const payload = dirtyPayloadRef.current;
          dirtyPayloadRef.current = null;
          if (loadedBaselineRef.current && loadedBaselineRef.current.noteId === payload.noteId) {
            loadedBaselineRef.current.html = payload.html;
          }
          updateNoteContent(payload.noteId, payload.html);
        }
      }, 120);
    },
  });

  editorInstanceRef.current = editor;

  useEffect(() => {
    if (!editor) return;

    if (!activeNote || isNoteLocked) {
      flushNow();
      loadedStateKeyRef.current = null;
      loadedBaselineRef.current = null;
      return;
    }

    const stateKey = `${activeNote.id}:${isNoteLocked ? 'locked' : 'open'}`;
    if (loadedStateKeyRef.current !== stateKey) {
      flushNow();
      loadedStateKeyRef.current = stateKey;
      const targetContent = unlockedNotes[activeNote.id] ?? activeNote.contentHtml ?? '';

      isSettingContentRef.current = true;
      try {
        editor.commands.setContent(targetContent || '<h1>New Note</h1><p></p>', false);
        loadedBaselineRef.current = {
          noteId: activeNote.id,
          html: editor.getHTML(),
        };
      } catch (err) {
        console.error('Error setting editor content:', err);
      } finally {
        isSettingContentRef.current = false;
      }

      // If this is a newly created note, immediately focus and highlight "New Note" title so user can type right away
      if (
        (targetContent === '<h1>New Note</h1><p></p>' || targetContent === '') &&
        Date.now() - activeNote.createdAt < 4000
      ) {
        requestAnimationFrame(() => {
          if (!editor.isDestroyed) {
            editor.commands.focus();
            const firstBlockSize = editor.state.doc.firstChild?.nodeSize || 0;
            if (firstBlockSize > 2) {
              editor.commands.setTextSelection({ from: 1, to: firstBlockSize - 1 });
            }
          }
        });
      }
    }
  }, [activeNote?.id, activeNote?.createdAt, isNoteLocked, unlockedNotes, editor, flushNow]);

  const editorStats = useMemo(() => {
    if (!activeNote || isNoteLocked) return { words: 0 };
    const html = unlockedNotes[activeNote.id] ?? activeNote.contentHtml ?? '';
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) return { words: 0 };
    return { words: text.split(/\s+/).filter(Boolean).length };
  }, [activeNote, isNoteLocked, unlockedNotes]);

  const stopVoiceStream = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (analyserRafRef.current !== null) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
    }
    setIsRecordingVoice(false);
    setRecordingSeconds(0);
    setAudioLevel(0);
  }, []);

  const handleCancelVoiceTyping = useCallback(() => {
    cancelVoiceRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        stopVoiceStream();
      }
    } else {
      stopVoiceStream();
    }
  }, [stopVoiceStream]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop(); } catch {}
      }
      stopVoiceStream();
    };
  }, [stopVoiceStream]);

  const handleToggleVoiceTyping = useCallback(async () => {
    if (isTranscribingVoice) return;

    if (isRecordingVoice && mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        stopVoiceStream();
      }
      return;
    }

    if (!activeNoteRef.current || isNoteLocked) {
      addToast({ type: 'warning', message: 'Open an unlocked note first to use voice typing.' });
      return;
    }

    const apiKey = settings.voiceTyping?.groqApiKey?.trim();
    if (!apiKey) {
      addToast({
        type: 'warning',
        message: 'Add your free Groq API key in Preferences → General to enable Voice Typing.',
      });
      return;
    }

    try {
      const selectedDeviceId = settings.voiceTyping?.deviceId?.trim();
      const baseAudioConstraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      };
      let stream: MediaStream;
      if (selectedDeviceId) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { ...baseAudioConstraints, deviceId: { exact: selectedDeviceId } },
          });
        } catch (devErr: any) {
          if (devErr?.name === 'OverconstrainedError' || devErr?.name === 'NotFoundError') {
            addToast({
              type: 'warning',
              message: 'Selected microphone not found — using default microphone.',
            });
            stream = await navigator.mediaDevices.getUserMedia({ audio: baseAudioConstraints });
          } else {
            throw devErr;
          }
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({ audio: baseAudioConstraints });
      }
      recordStreamRef.current = stream;
      audioChunksRef.current = [];
      cancelVoiceRef.current = false;

      // Live microphone volume analyzer for smooth equalizer animation
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.72;
          source.connect(analyser);
          audioCtxRef.current = ctx;

          const dataArr = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            analyser.getByteFrequencyData(dataArr);
            let sum = 0;
            for (let i = 0; i < dataArr.length; i++) {
              sum += dataArr[i];
            }
            const avg = sum / dataArr.length;
            const normalized = Math.min(1, Math.max(0, (avg - 6) / 62));
            setAudioLevel(normalized);
            analyserRafRef.current = requestAnimationFrame(tick);
          };
          analyserRafRef.current = requestAnimationFrame(tick);
        }
      } catch {}

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        const wasCancelled = cancelVoiceRef.current;
        cancelVoiceRef.current = false;
        const chunks = audioChunksRef.current;
        const mimeType = recorder.mimeType || 'audio/webm';
        stopVoiceStream();

        if (wasCancelled || !chunks.length) return;
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 400) {
          addToast({ type: 'info', message: 'Recording was too short. Try speaking a bit longer.' });
          return;
        }

        setIsTranscribingVoice(true);
        try {
          const arrayBuffer = await blob.arrayBuffer();
          const res = await transcribeVoiceAudio(
            arrayBuffer,
            mimeType,
            apiKey,
            settings.voiceTyping?.language || 'auto'
          );

          if (res.error) {
            addToast({ type: 'error', message: res.error });
            return;
          }

          const transcript = (res.text || '').trim();
          const ed = editorInstanceRef.current;
          if (!transcript) {
            addToast({ type: 'info', message: 'Only silence or pauses detected — nothing inserted.' });
            return;
          }

          if (ed && !ed.isDestroyed) {
            const { from } = ed.state.selection;
            const prevChar = from > 1 ? ed.state.doc.textBetween(from - 1, from, ' ') : '';
            const needsSpace = prevChar.length > 0 && !/\s/.test(prevChar);
            ed.chain()
              .focus()
              .insertContent(needsSpace ? ` ${transcript}` : transcript)
              .run();
          }
        } catch (err: any) {
          addToast({ type: 'error', message: err?.message || 'Voice transcription failed.' });
        } finally {
          setIsTranscribingVoice(false);
        }
      };

      recorder.start(250);
      setIsRecordingVoice(true);
      setRecordingSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err: any) {
      stopVoiceStream();
      addToast({
        type: 'error',
        message:
          err?.name === 'NotAllowedError'
            ? 'Microphone access denied. Allow mic permission in Windows Settings.'
            : 'Could not access microphone.',
      });
    }
  }, [isRecordingVoice, isTranscribingVoice, isNoteLocked, settings.voiceTyping, stopVoiceStream, addToast]);

  useEffect(() => {
    const onVoiceKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        void handleToggleVoiceTyping();
      }
    };
    window.addEventListener('keydown', onVoiceKey);
    return () => window.removeEventListener('keydown', onVoiceKey);
  }, [handleToggleVoiceTyping]);

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNote || !unlockPassword) return;

    setIsUnlocking(true);
    setUnlockError(null);
    const success = await unlockNote(activeNote.id, unlockPassword);
    setIsUnlocking(false);

    if (success) {
      setUnlockPassword('');
    } else {
      setUnlockError('Incorrect password. Please try again.');
    }
  };

  const handleInsertImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && editor) {
      const reader = new FileReader();
      reader.onload = async () => {
        if (typeof reader.result === 'string') {
          const mediaUrl = await saveMediaAttachment(reader.result);
          (editor.chain().focus() as any)
            .setImage({ src: mediaUrl, width: '100%', alignment: 'center' })
            .run();
        }
      };
      reader.readAsDataURL(file);
    }
    if (e.target) e.target.value = '';
  };

  const handleUrlPromptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    const raw = urlPromptValue.trim();

    if (urlPromptMode === 'link') {
      if (!raw) {
        editor.chain().focus().extendMarkRange('link').unsetLink().run();
      } else {
        const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
        editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
      }
      setUrlPromptMode('none');
      return;
    }

    if (urlPromptMode === 'card' && raw) {
      const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      setIsLoadingUrlCard(true);
      try {
        const meta = await fetchLinkMetadata(normalized);
        (editor.chain().focus() as any)
          .insertContent([
            {
              type: 'linkCard',
              attrs: {
                url: meta.url,
                videoId: meta.videoId || extractYouTubeVideoId(normalized),
                title: meta.title,
                description: meta.description || normalized,
                image: meta.image || null,
                domain: meta.domain || extractDomain(normalized),
              },
            },
            { type: 'paragraph' },
          ])
          .run();
      } finally {
        setIsLoadingUrlCard(false);
        setUrlPromptMode('none');
      }
    }
  };

  if (!activeNote) {
    return (
      <div className="editor-pane">
        <EditorToolbar
          isRichToolbarOpen={false}
          onToggleRichToolbar={() => {}}
          onOpenLockModal={() => {}}
          onOpenCommandPalette={onOpenCommandPalette}
          onConfirmPermanentDelete={onConfirmPermanentDelete}
        />
        <div className="empty-editor-state">
          <div className="empty-editor-icon">
            <FileText size={28} />
          </div>
          <div className="empty-editor-title">Select or create a note</div>
          <div className="empty-editor-sub">
            Press <strong>Ctrl+N</strong> for a new note or <strong>Ctrl+K</strong> to search instantly.
          </div>
          <button
            type="button"
            className="apple-btn"
            style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px' }}
            onClick={() => createNote()}
          >
            <Plus size={15} />
            <span>New Note</span>
          </button>
        </div>
      </div>
    );
  }

  const handleAddTagSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (newTagInput.trim() && activeNote) {
      addTagToNote(activeNote.id, newTagInput.trim());
      setNewTagInput('');
      setIsAddingTag(false);
    }
  };

  return (
    <ErrorBoundary fallbackTitle="Editor encountered an issue">
      <div ref={editorWrapperRef} className={`editor-pane ${isFocusMode ? 'focus-mode-pane' : ''}`}>
        <EditorToolbar
          isRichToolbarOpen={isRichToolbarOpen}
          onToggleRichToolbar={() => setIsRichToolbarOpen(!isRichToolbarOpen)}
          onOpenLockModal={onOpenLockModal}
          onOpenCommandPalette={onOpenCommandPalette}
          onConfirmPermanentDelete={onConfirmPermanentDelete}
          onInsertChecklist={() => editor?.chain().focus().toggleTaskList().run()}
          onInsertTable={() =>
            editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
          onInsertImage={() => fileInputRef.current?.click()}
          onInsertLinkCard={() => {
            setUrlPromptValue('');
            setUrlPromptMode('card');
          }}
          onInsertCodeBlock={() => editor?.chain().focus().toggleCodeBlock().run()}
          onInsertDivider={() => editor?.chain().focus().setHorizontalRule().run()}
          isRecordingVoice={isRecordingVoice}
          isTranscribingVoice={isTranscribingVoice}
          recordingSeconds={recordingSeconds}
          audioLevel={audioLevel}
          onToggleVoiceTyping={() => void handleToggleVoiceTyping()}
        />

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleInsertImage}
        />

        {isRichToolbarOpen && !isNoteLocked && <RichTextToolbar editor={editor} />}

        {/* Inline URL Input Modal for Link or Rich Card */}
        {urlPromptMode !== 'none' && (
          <div className="modal-overlay" onClick={() => setUrlPromptMode('none')}>
            <div className="modal-box" style={{ width: '420px' }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <span style={{ fontSize: '14px', fontWeight: 600 }}>
                  {urlPromptMode === 'card' ? 'Embed YouTube or Web Preview Card' : 'Insert Link'}
                </span>
                <button type="button" className="icon-btn xs" onClick={() => setUrlPromptMode('none')}>
                  <X size={14} />
                </button>
              </div>
              <form onSubmit={handleUrlPromptSubmit}>
                <div className="modal-body">
                  <input
                    type="text"
                    autoFocus
                    className="lock-input"
                    style={{ width: '100%' }}
                    placeholder="https://youtube.com/watch?v=... or any link"
                    value={urlPromptValue}
                    onChange={(e) => setUrlPromptValue(e.target.value)}
                  />
                </div>
                <div className="modal-footer">
                  <button type="button" className="apple-btn-secondary" onClick={() => setUrlPromptMode('none')}>
                    Cancel
                  </button>
                  <button type="submit" className="apple-btn" disabled={isLoadingUrlCard}>
                    {isLoadingUrlCard ? 'Fetching...' : urlPromptMode === 'card' ? 'Add Card' : 'Apply Link'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {activeNote.isDeleted && (
          <div className="trash-banner">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertTriangle size={15} />
              <span>This note is in Recently Deleted.</span>
            </div>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button
                type="button"
                style={{ fontWeight: 600, fontSize: '12px', textDecoration: 'underline' }}
                onClick={() => restoreNote(activeNote.id)}
              >
                Restore Note
              </button>
              <button
                type="button"
                style={{ fontWeight: 600, fontSize: '12px', textDecoration: 'underline' }}
                onClick={() => onConfirmPermanentDelete(activeNote.id)}
              >
                Delete Forever
              </button>
            </div>
          </div>
        )}

        {isNoteLocked ? (
          <div className="locked-screen">
            <div className="lock-badge">
              <Lock size={28} />
            </div>
            <h2 className="lock-title">Locked Note</h2>
            <p className="lock-subtitle">Enter your password to view and edit this note.</p>

            <form className="lock-form" onSubmit={handleUnlockSubmit}>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoFocus
                  className="lock-input"
                  style={{ width: '100%', paddingRight: '36px' }}
                  placeholder="Password"
                  value={unlockPassword}
                  onChange={(e) => setUnlockPassword(e.target.value)}
                />
                <button
                  type="button"
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              {settings.lockHint && (
                <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  Hint: {settings.lockHint}
                </div>
              )}

              {unlockError && <div style={{ fontSize: '12px', color: '#ef4444' }}>{unlockError}</div>}

              <button
                type="submit"
                className="apple-btn"
                disabled={isUnlocking}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <KeyRound size={14} />
                <span>{isUnlocking ? 'Unlocking...' : 'Unlock Note'}</span>
              </button>
            </form>
          </div>
        ) : (
          <div
            className="editor-scroll-area"
            onClick={(e) => {
              if (e.target === e.currentTarget && editor) {
                const endPos = editor.state.doc.content.size;
                const lastChild = editor.state.doc.lastChild;
                if (!lastChild || lastChild.type.name !== 'paragraph') {
                  editor.chain().insertContentAt(endPos, { type: 'paragraph' }).focus('end').run();
                } else {
                  editor.commands.focus('end');
                }
              }
            }}
          >
            <div className={`editor-canvas ${isFocusMode ? 'focus-mode-canvas' : ''}`}>
              {/* Clean Editorial Meta Header */}
              <div className="editor-meta-header">
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                  {activeNote.tags &&
                    activeNote.tags.map((t) => (
                      <span
                        key={t}
                        className="editor-tag-pill"
                        title={`Filter notes with #${t}`}
                        onClick={() => setSidebarSelection({ type: 'tag', tag: t })}
                      >
                        <Hash size={10} />
                        <span>{t}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeTagFromNote(activeNote.id, t);
                          }}
                          className="editor-tag-remove"
                          title="Remove tag"
                        >
                          <X size={10} />
                        </button>
                      </span>
                    ))}

                  {isAddingTag ? (
                    <form onSubmit={handleAddTagSubmit} style={{ display: 'inline-flex', alignItems: 'center' }}>
                      <input
                        type="text"
                        autoFocus
                        placeholder="tag..."
                        value={newTagInput}
                        onChange={(e) => setNewTagInput(e.target.value)}
                        onBlur={() => {
                          if (newTagInput.trim()) handleAddTagSubmit();
                          else setIsAddingTag(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setIsAddingTag(false);
                        }}
                        className="editor-tag-input"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsAddingTag(true)}
                      className="editor-add-tag-btn"
                      title="Add tag"
                    >
                      <Plus size={10} />
                      <span>Tag</span>
                    </button>
                  )}
                </div>

                <div className="editor-date-stamp">{formatEditorHeaderDate(activeNote.updatedAt)}</div>
              </div>

              {/* Floating BubbleMenu on Text Selection */}
              {editor && (
                <BubbleMenu
                  editor={editor}
                  tippyOptions={{ duration: 120, placement: 'top' }}
                  shouldShow={({ state }) => {
                    const { selection } = state;
                    return !selection.empty && !('node' in selection);
                  }}
                  className="bubble-menu-pill"
                >
                  <button
                    type="button"
                    className={`bubble-btn ${editor.isActive('heading', { level: 1 }) ? 'active' : ''}`}
                    onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                    title="Title"
                  >
                    <Heading1 size={13} />
                  </button>
                  <button
                    type="button"
                    className={`bubble-btn ${editor.isActive('heading', { level: 2 }) ? 'active' : ''}`}
                    onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                    title="Heading"
                  >
                    <Heading2 size={13} />
                  </button>
                  <span className="bubble-sep" />
                  <button
                    type="button"
                    className={`bubble-btn ${editor.isActive('bold') ? 'active' : ''}`}
                    onClick={() => editor.chain().focus().toggleBold().run()}
                    title="Bold"
                  >
                    <Bold size={13} />
                  </button>
                  <button
                    type="button"
                    className={`bubble-btn ${editor.isActive('italic') ? 'active' : ''}`}
                    onClick={() => editor.chain().focus().toggleItalic().run()}
                    title="Italic"
                  >
                    <Italic size={13} />
                  </button>
                  <button
                    type="button"
                    className={`bubble-btn ${editor.isActive('underline') ? 'active' : ''}`}
                    onClick={() => editor.chain().focus().toggleUnderline().run()}
                    title="Underline"
                  >
                    <UnderlineIcon size={13} />
                  </button>
                  <button
                    type="button"
                    className={`bubble-btn ${editor.isActive('strike') ? 'active' : ''}`}
                    onClick={() => editor.chain().focus().toggleStrike().run()}
                    title="Strikethrough"
                  >
                    <Strikethrough size={13} />
                  </button>
                  <button
                    type="button"
                    className={`bubble-btn ${editor.isActive('highlight') ? 'active' : ''}`}
                    onClick={() => editor.chain().focus().toggleHighlight().run()}
                    title="Highlight"
                  >
                    <Highlighter size={13} />
                  </button>
                  <button
                    type="button"
                    className={`bubble-btn ${editor.isActive('code') ? 'active' : ''}`}
                    onClick={() => editor.chain().focus().toggleCode().run()}
                    title="Code"
                  >
                    <Code size={13} />
                  </button>
                  <button
                    type="button"
                    className={`bubble-btn ${editor.isActive('link') ? 'active' : ''}`}
                    onClick={() => {
                      setUrlPromptValue(editor.getAttributes('link').href || '');
                      setUrlPromptMode('link');
                    }}
                    title="Link"
                  >
                    <LinkIcon size={13} />
                  </button>
                </BubbleMenu>
              )}

              <EditorContent editor={editor} />
            </div>

            {/* Floating Live Listening / Transcribing Pill */}
            {(isRecordingVoice || isTranscribingVoice) && (
              <div className="voice-floating-overlay no-drag">
                {isRecordingVoice ? (
                  <>
                    <div className="voice-wave-bars" aria-hidden="true">
                      {[0.45, 0.8, 1.0, 0.72, 0.5].map((weight, idx) => {
                        const h = Math.max(4, Math.round(4 + audioLevel * 18 * weight));
                        return (
                          <span
                            key={idx}
                            className="voice-wave-bar"
                            style={{ height: `${h}px` }}
                          />
                        );
                      })}
                    </div>
                    <span className="voice-floating-label">
                      {audioLevel > 0.08 ? 'Listening...' : 'Speak now...'}
                    </span>
                    <span className="voice-floating-timer">
                      {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      className="voice-action-btn stop"
                      onClick={() => void handleToggleVoiceTyping()}
                      title="Stop & Type into Note (Ctrl+Shift+M)"
                    >
                      Stop &amp; Insert
                    </button>
                    <button
                      type="button"
                      className="voice-action-btn cancel"
                      onClick={handleCancelVoiceTyping}
                      title="Cancel recording"
                    >
                      <X size={13} />
                    </button>
                  </>
                ) : (
                  <>
                    <Loader2 size={14} className="spin" color="var(--accent)" />
                    <span className="voice-floating-label">Filtering pauses &amp; typing...</span>
                  </>
                )}
              </div>
            )}

            {/* Whisper-quiet Floating Corner Status Pill */}
            <div className="floating-status-pill no-drag">
              <span>{editorStats.words} words</span>
              <span>·</span>
              {saveStatus === 'saving' ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <Loader2 size={11} className="spin" />
                  Saving
                </span>
              ) : saveStatus === 'error' ? (
                <span style={{ color: '#ef4444' }}>Save issue</span>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <Check size={11} color="#22c55e" />
                  Saved
                </span>
              )}
            </div>
          </div>
        )}

        {/* Slash "/" Command Menu */}
        {slashState.open && editor && !isNoteLocked && (
          <SlashMenu
            editor={editor}
            query={slashState.query}
            position={slashState.position}
            onClose={() => setSlashState((s) => ({ ...s, open: false }))}
            onTriggerImageUpload={() => fileInputRef.current?.click()}
            onTriggerLinkCard={() => {
              setUrlPromptValue('');
              setUrlPromptMode('card');
            }}
          />
        )}
      </div>
    </ErrorBoundary>
  );
};
