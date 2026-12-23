import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play,
  Save,
  Wand2,
  Share2,
  FileText,
  Code,
  AlertTriangle,
  Plus,
  Trash2,
  X,
  Paperclip,
  Copy,
  Check,
  Eye,
  Eraser,
  Maximize2,
  Minimize2,
  Upload,
  Sparkles,
  Command,
  MoreHorizontal,
} from 'lucide-react';
import {
  detectVariables,
  lintPromptGuardrails,
  compileFinalPrompt,
  estimateTokens,
  estimateTokenBreakdown,
  PROMPT_DIALECTS,
} from '../lib/promptUtils';

const DIALECT_STORAGE_KEY = 'promptcraft_dialect';

function readStoredDialect() {
  try {
    const saved = localStorage.getItem(DIALECT_STORAGE_KEY);
    if (saved && PROMPT_DIALECTS.some((d) => d.id === saved)) return saved;
  } catch {
    // storage blocked
  }
  return 'standard';
}

/**
 * Slim horizontal stacked progress bar + tabular legend showing token budget per section.
 */
function TokenBreakdownBar({ breakdown }) {
  const nonZero = (breakdown?.sections || []).filter((s) => s.tokens > 0);
  if (!nonZero.length || !breakdown.total) return null;

  return (
    <div className="space-y-1.5 p-2 rounded-lg border border-[var(--border-subtle)] studio-surface">
      <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-zinc-400">
        <span className="font-semibold uppercase tracking-wider">Token Weight Breakdown</span>
        <span className="tabular-nums font-mono">~{breakdown.total} tok total</span>
      </div>
      <div className="token-bar" role="img" aria-label="Prompt token weight breakdown by section">
        {nonZero.map((seg) => (
          <div
            key={seg.key}
            className={`token-seg token-seg-${seg.key}`}
            style={{ width: `${Math.max(seg.pct, 2)}%` }}
            title={`${seg.label}: ~${seg.tokens} tok (${seg.pct}%)`}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono tabular-nums text-slate-600 dark:text-zinc-300">
        {nonZero.map((seg) => (
          <span
            key={seg.key}
            className="inline-flex items-center gap-1"
            title={`${seg.label}: ~${seg.tokens} tok (${seg.pct}%)`}
          >
            <span className={`token-dot token-seg-${seg.key}`} aria-hidden="true" />
            <span>{seg.label}</span>
            <span className="text-slate-400 dark:text-zinc-500">
              {seg.tokens} ({seg.pct}%)
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

const EDITOR_SPRING = { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 };

/**
 * Animated SVG radial progress ring for the prompt quality/security score.
 */
function ScoreRing({ score = 0, passed = true }) {
  const radius = 6.5;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;
  const strokeColor = passed ? '#10b981' : '#f59e0b';

  return (
    <svg width="16" height="16" viewBox="0 0 18 18" className="-rotate-90 shrink-0" aria-hidden="true">
      <circle
        cx="9"
        cy="9"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.18"
        strokeWidth="2.2"
      />
      <motion.circle
        cx="9"
        cy="9"
        r={radius}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray={circumference}
        initial={false}
        animate={{ strokeDashoffset, stroke: strokeColor }}
        transition={EDITOR_SPRING}
      />
    </svg>
  );
}

/**
 * Renders compiled prompt text with clickable {{variable}} pills for two-way sync.
 */
function CompiledPreviewContent({ text, activeVar, onSelectVar }) {
  if (!text) {
    return 'Start typing your prompt to see the compiled preview...';
  }
  const parts = text.split(/(\{\{[a-zA-Z0-9_-]+\}\})/g);
  return parts.map((part, i) => {
    const match = part.match(/^\{\{([a-zA-Z0-9_-]+)\}\}$/);
    if (!match) return <React.Fragment key={i}>{part}</React.Fragment>;
    const varName = match[1];
    return (
      <button
        key={`${varName}-${i}`}
        type="button"
        data-active={activeVar === varName ? 'true' : 'false'}
        onClick={() => onSelectVar && onSelectVar(varName)}
        title={`Jump to {{${varName}}} input`}
        className="preview-var-pill"
      >
        {part}
      </button>
    );
  });
}

/**
 * Auto-growing textarea that fits multi-line content without clipping top lines,
 * while preserving manual vertical drag resizing via CSS `resize: vertical`.
 */
function AutoGrowTextarea({ value, className = '', minRows = 2, ...rest }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Measure natural content height so top lines are never clipped
    el.style.height = 'auto';
    const maxPx = Math.max(220, Math.round(window.innerHeight * 0.55));
    const nextHeight = Math.min(el.scrollHeight + 2, maxPx);
    el.style.height = `${nextHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      value={value}
      rows={minRows}
      className={`auto-grow-textarea ${className}`}
      {...rest}
    />
  );
}

export default function PromptEditor({
  promptState,
  onChange,
  onRun,
  onSave,
  onClear,
  isSavedPrompt = false,
  onDeleteSaved,
  onCritique,
  onShare,
  isGenerating,
  mode = 'pro', // 'pro' | 'guided'
  onModeToggle,
  variableValues,
  onVariableChange,
  isMaximized = false,
  onToggleMaximize,
  onOpenPalette,
  onLoadStarter,
}) {
  const [editorTab, setEditorTab] = useState('system'); // 'system' | 'user' | 'fewshot' | 'chain' | 'preview'
  const [showGuidedPreview, setShowGuidedPreview] = useState(false);
  const [showVariableDrawer, setShowVariableDrawer] = useState(true);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [dialect, setDialect] = useState(readStoredDialect);
  const [activeVar, setActiveVar] = useState(null);

  useEffect(() => {
    try {
      localStorage.setItem(DIALECT_STORAGE_KEY, dialect);
    } catch {
      // storage blocked
    }
  }, [dialect]);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const dragDepthRef = useRef(0);
  const varInputRefs = useRef({});

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onPointerDown = (e) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [moreMenuOpen]);

  const focusVariableInput = useCallback((varName) => {
    setActiveVar(varName);
    setShowVariableDrawer(true);
    requestAnimationFrame(() => {
      const input = varInputRefs.current[varName];
      if (input) {
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        input.focus();
      }
    });
  }, []);

  const isBlankDraft = useMemo(() => {
    return !(
      promptState.systemPrompt?.trim() ||
      promptState.userPrompt?.trim() ||
      promptState.role?.trim() ||
      promptState.goal?.trim() ||
      promptState.context?.trim() ||
      promptState.constraints?.trim() ||
      promptState.tone?.trim()
    );
  }, [promptState]);

  const compiledPrompt = useMemo(
    () => compileFinalPrompt(promptState, variableValues, dialect),
    [promptState, variableValues, dialect]
  );

  const compiledTokens = useMemo(
    () => estimateTokens(compiledPrompt),
    [compiledPrompt]
  );

  const tokenBreakdown = useMemo(
    () => estimateTokenBreakdown(promptState, variableValues),
    [promptState, variableValues]
  );

  const handleCopyPrompt = useCallback(async () => {
    if (!compiledPrompt) return;
    try {
      await navigator.clipboard.writeText(compiledPrompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    } catch (err) {
      console.warn('Copy prompt failed:', err);
    }
  }, [compiledPrompt]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleCopyPrompt();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCopyPrompt]);

  // Detect variables dynamically across all prompt fields
  const detectedVars = useMemo(() => {
    return detectVariables(
      promptState.systemPrompt || '',
      promptState.userPrompt || '',
      promptState.role || '',
      promptState.goal || '',
      promptState.context || '',
      promptState.constraints || '',
      promptState.tone || '',
      ...(promptState.chainSteps || []).map((s) => s.prompt || '')
    );
  }, [promptState]);

  // Real-time Guardrail Linter
  const linterResult = useMemo(() => {
    return lintPromptGuardrails(promptState);
  }, [promptState]);

  // Handle file uploads/attachments
  const processFiles = (filesList) => {
    const files = Array.from(filesList || []);
    if (!files.length) return;

    files.forEach((file) => {
      const reader = new FileReader();
      const isText = file.type.startsWith('text/') || file.name.match(/\.(txt|md|csv|json|js|ts|py|html|css)$/i);
      const isImage = file.type.startsWith('image/');

      if (isText) {
        reader.onload = (event) => {
          const content = event.target.result;
          onChange({
            ...promptState,
            attachments: [
              ...(promptState.attachments || []),
              { name: file.name, type: 'text', content, size: file.size },
            ],
          });
        };
        reader.readAsText(file);
      } else if (isImage) {
        reader.onload = (event) => {
          const content = event.target.result;
          onChange({
            ...promptState,
            attachments: [
              ...(promptState.attachments || []),
              { name: file.name, type: 'image', content, size: file.size },
            ],
          });
        };
        reader.readAsDataURL(file);
      }
    });
  };

  const handleFileUpload = (e) => {
    processFiles(e.target.files);
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    if (e.dataTransfer?.types?.includes('Files')) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    if (e.dataTransfer?.files) {
      processFiles(e.dataTransfer.files);
    }
  };

  const removeAttachment = (index) => {
    const next = [...(promptState.attachments || [])];
    next.splice(index, 1);
    onChange({ ...promptState, attachments: next });
  };

  // Quick fix handler for guardrails
  const applyQuickFix = (fixType, variable) => {
    if (fixType === 'wrap-xml') {
      const sys = promptState.systemPrompt
        ? `<instructions>\n${promptState.systemPrompt}\n</instructions>`
        : `<instructions>\nAct as ${promptState.role || 'an expert assistant'}.\n</instructions>`;
      const usr = promptState.userPrompt
        ? `<context>\n${promptState.userPrompt}\n</context>`
        : `<context>\n${promptState.goal || ''}\n</context>`;
      onChange({ ...promptState, systemPrompt: sys, userPrompt: usr });
    } else if (fixType === 'add-negative-constraint') {
      const existing = promptState.constraints || '';
      const added = '\n- Do not assume unstated parameters or hallucinate missing data.\n- Avoid conversational filler.';
      onChange({ ...promptState, constraints: (existing + added).trim() });
    } else if (fixType === 'specify-json-format') {
      const existing = promptState.constraints || '';
      const added = '\nOutput strictly in valid JSON format matching the schema without markdown codeblocks.';
      onChange({ ...promptState, constraints: (existing + added).trim() });
    } else if (fixType === 'isolate-variable' && variable) {
      const usr = promptState.userPrompt || '';
      const fixed = usr.replaceAll(`{{${variable}}}`, `<user_input name="${variable}">{{${variable}}}</user_input>`);
      onChange({ ...promptState, userPrompt: fixed });
    }
  };

  // Few-Shot management
  const addFewShot = () => {
    const list = [...(promptState.fewShotExamples || []), { input: '', output: '' }];
    onChange({ ...promptState, fewShotExamples: list });
  };

  const updateFewShot = (index, field, val) => {
    const list = [...(promptState.fewShotExamples || [])];
    list[index] = { ...list[index], [field]: val };
    onChange({ ...promptState, fewShotExamples: list });
  };

  const removeFewShot = (index) => {
    const list = [...(promptState.fewShotExamples || [])];
    list.splice(index, 1);
    onChange({ ...promptState, fewShotExamples: list });
  };

  // Chaining steps management
  const addChainStep = () => {
    const steps = [...(promptState.chainSteps || [])];
    const stepNum = steps.length + 1;
    steps.push({
      id: `step-${stepNum}`,
      name: `Step ${stepNum}`,
      prompt: stepNum === 1 ? 'Extract the primary requirements from {{user_input}}.' : `Critique and polish {{step_${stepNum - 1}_output}}.`,
    });
    onChange({ ...promptState, chainSteps: steps });
  };

  const updateChainStep = (index, field, val) => {
    const steps = [...(promptState.chainSteps || [])];
    steps[index] = { ...steps[index], [field]: val };
    onChange({ ...promptState, chainSteps: steps });
  };

  const removeChainStep = (index) => {
    const steps = [...(promptState.chainSteps || [])];
    steps.splice(index, 1);
    onChange({ ...promptState, chainSteps: steps });
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="editor-pane-root relative flex flex-col flex-1 h-full min-w-0 studio-canvas border-r border-[var(--border-subtle)]"
    >
      {/* Glassmorphic Drag-and-Drop Overlay */}
      <AnimatePresence>
        {isDragOver && (
          <motion.div
            key="dropzone"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className="dropzone-overlay"
          >
            <div className="w-12 h-12 rounded-2xl studio-elevated border flex items-center justify-center">
              <Upload size={22} className="text-[#7c6cf0]" />
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Drop context file to attach
            </p>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Supports .txt, .md, .csv, .json, code files, and images
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Minimal Editor Header: Title + Mode Switcher + Secondary / More Menu */}
      <div className="editor-header studio-chrome flex items-center justify-between gap-2 px-3 py-2 border-b relative z-20">
        {/* Left Side: Title Container */}
        <div className="editor-title-container flex items-center min-w-0 flex-1">
          <input
            type="text"
            value={promptState.title || ''}
            onChange={(e) => onChange({ ...promptState, title: e.target.value })}
            placeholder="Untitled Prompt"
            className="editor-title-input w-full text-sm font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-none focus:outline-hidden focus:ring-0 truncate overflow-hidden text-ellipsis whitespace-nowrap"
          />
        </div>

        {/* Right Side: Minimal Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Mode switch */}
          <button
            onClick={onModeToggle}
            className="text-xs px-2.5 py-1 rounded-md border border-[var(--border-subtle)] studio-surface text-slate-700 dark:text-zinc-200 hover:border-[var(--border-strong)] font-medium transition-colors shrink-0 whitespace-nowrap"
          >
            {mode === 'pro' ? 'Pro Mode' : 'Guided'}
          </button>

          {/* Inline secondary actions (icon-only 440–640px, tucked into ⋯ menu < 440px) */}
          <button
            onClick={onCritique}
            disabled={isGenerating}
            title="Critique & Upgrade (AI Prompt Optimizer)"
            aria-label="Critique and Upgrade"
            className="pane-secondary-inline flex items-center gap-1 text-xs px-2 py-1 rounded-md border border-purple-500/25 bg-purple-500/10 text-purple-700 dark:text-purple-300 hover:bg-purple-500/20 font-medium transition-colors shrink-0"
          >
            <Wand2 size={13} />
            <span className="pane-btn-label">Critique</span>
          </button>

          <button
            onClick={onShare}
            title="Generate Shareable URL State Link"
            aria-label="Share Prompt State"
            className="pane-secondary-inline p-1.5 rounded-md text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-zinc-800 transition-colors shrink-0"
          >
            <Share2 size={14} />
          </button>

          <button
            onClick={onSave}
            title="Save Snapshot to Library (Cmd/Ctrl + S)"
            aria-label="Save Snapshot to Library"
            className="pane-secondary-inline flex items-center gap-1 text-xs px-2 py-1 rounded-md border border-[var(--border-subtle)] studio-surface text-slate-700 dark:text-zinc-200 hover:border-[var(--border-strong)] font-medium transition-colors shrink-0"
          >
            <Save size={13} />
            <span className="pane-btn-label">Save</span>
          </button>

          {onClear && (
            <button
              type="button"
              onClick={onClear}
              title="Clear all active prompt fields"
              aria-label="Clear prompt"
              className="pane-secondary-inline flex items-center gap-1 text-xs px-2 py-1 rounded-md border border-[var(--border-subtle)] bg-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-200/60 dark:hover:bg-zinc-800 font-medium transition-colors shrink-0"
            >
              <Eraser size={13} />
              <span className="pane-btn-label">Clear</span>
            </button>
          )}

          {isSavedPrompt && onDeleteSaved && (
            <button
              type="button"
              onClick={onDeleteSaved}
              title="Delete this saved prompt from Library"
              aria-label="Delete saved prompt"
              className="pane-secondary-inline flex items-center gap-1 text-xs px-2 py-1 rounded-md border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 font-medium transition-colors shrink-0"
            >
              <Trash2 size={13} />
              <span className="pane-btn-label">Delete</span>
            </button>
          )}

          {/* ⋯ More Overflow Menu (shown below 440px pane width) */}
          <div ref={moreMenuRef} className="relative pane-more-trigger">
            <button
              type="button"
              onClick={() => setMoreMenuOpen((prev) => !prev)}
              title="More actions"
              aria-label="More prompt actions"
              aria-expanded={moreMenuOpen}
              className="p-1.5 rounded-md border border-[var(--border-subtle)] studio-surface text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <MoreHorizontal size={14} />
            </button>
            <AnimatePresence>
              {moreMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.96 }}
                  transition={{ duration: 0.12 }}
                  className="pane-more-menu studio-elevated absolute right-0 top-full mt-1.5 w-44 rounded-lg border py-1 text-xs"
                >
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => { setMoreMenuOpen(false); onCritique(); }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-purple-600 dark:text-purple-300 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-40"
                  >
                    <Wand2 size={13} />
                    <span>Critique & Upgrade</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMoreMenuOpen(false); onShare(); }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  >
                    <Share2 size={13} />
                    <span>Share Link</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMoreMenuOpen(false); onSave(); }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  >
                    <Save size={13} />
                    <span>Save Snapshot</span>
                  </button>
                  {onClear && (
                    <button
                      type="button"
                      onClick={() => { setMoreMenuOpen(false); onClear(); }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                    >
                      <Eraser size={13} />
                      <span>Clear Prompt</span>
                    </button>
                  )}
                  {isSavedPrompt && onDeleteSaved && (
                    <button
                      type="button"
                      onClick={() => { setMoreMenuOpen(false); onDeleteSaved(); }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 size={13} />
                      <span>Delete Saved</span>
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Maximize / Restore Editor Pane */}
          {onToggleMaximize && (
            <button
              type="button"
              onClick={onToggleMaximize}
              title={isMaximized ? 'Restore Split Layout' : 'Maximize Prompt Editor'}
              aria-label={isMaximized ? 'Restore Split Layout' : 'Maximize Prompt Editor'}
              className="hidden md:inline-flex p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-zinc-800 transition-colors shrink-0"
            >
              {isMaximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          )}
        </div>
      </div>

      {/* PRO MODE: Tab Navigation with gliding layoutId underline */}
      {mode === 'pro' && (
        <div className="flex items-center justify-between gap-2 px-3 border-b border-[var(--border-subtle)] studio-surface text-xs overflow-x-auto">
          <div className="flex gap-1 shrink-0">
            {[
              { id: 'system', label: 'System Prompt' },
              { id: 'user', label: 'User Request / Context' },
              { id: 'fewshot', label: `Few-Shot (${(promptState.fewShotExamples || []).length})` },
              { id: 'chain', label: `Chaining (${(promptState.chainSteps || []).length})` },
              { id: 'preview', label: 'Compiled Preview', icon: Eye },
            ].map((tab) => {
              const active = editorTab === tab.id;
              const TabIcon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setEditorTab(tab.id)}
                  className={`relative py-2 px-3 font-medium transition-colors flex items-center gap-1 whitespace-nowrap ${
                    active
                      ? 'text-[#6366f1] dark:text-[#a5b4fc]'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {TabIcon && <TabIcon size={12} />}
                  <span>{tab.label}</span>
                  {active && (
                    <motion.span
                      layoutId="editor-pro-underline"
                      transition={EDITOR_SPRING}
                      className="absolute left-0 right-0 bottom-0 h-[2px] rounded-full bg-[#6366f1] dark:bg-[#7c6cf0]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label className="cursor-pointer text-[11px] text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1">
              <Paperclip size={13} />
              <span>Attach File</span>
              <input
                type="file"
                multiple
                onChange={handleFileUpload}
                className="hidden"
                accept=".txt,.md,.csv,.json,.js,.ts,.py,.png,.jpg,.jpeg"
              />
            </label>
          </div>
        </div>
      )}

      {/* Editor Content Body (extra bottom padding so last variable input is never clipped) */}
      <div
        className="flex-1 flex flex-col min-h-0 overflow-y-auto p-3 pb-12 space-y-3"
        style={{ paddingBottom: '3rem' }}
      >
        {/* Minimal empty-state quick-action bar when cleared */}
        {isBlankDraft && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg studio-surface border text-[11px] text-slate-500 dark:text-zinc-400">
            <span>Blank workspace — start typing below or pick a quick action.</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {onLoadStarter && (
                <button
                  type="button"
                  onClick={onLoadStarter}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--border-subtle)] hover:border-[#7c6cf0]/60 text-slate-700 dark:text-zinc-200 transition-colors"
                >
                  <Sparkles size={11} className="text-[#7c6cf0]" />
                  <span>Load starter</span>
                </button>
              )}
              {onOpenPalette && (
                <button
                  type="button"
                  onClick={onOpenPalette}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--border-subtle)] hover:border-[#7c6cf0]/60 text-slate-700 dark:text-zinc-200 transition-colors"
                >
                  <Command size={11} />
                  <span>⌘K Commands</span>
                </button>
              )}
            </div>
          </div>
        )}
        {/* GUARDRAIL WARNINGS ACCORDION / BANNER */}
        {linterResult.issues.length > 0 && (
          <div className="p-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                <AlertTriangle size={14} className="text-amber-500 shrink-0" />
                <span>Prompt Guardrail & Security Warnings ({linterResult.issues.length})</span>
              </div>
            </div>
            <div className="space-y-1.5 text-slate-700 dark:text-slate-300">
              {linterResult.issues.map((issue) => (
                <div key={issue.id} className="flex items-start justify-between gap-2 text-[11px]">
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{issue.title}: </span>
                    <span>{issue.message}</span>
                  </div>
                  {issue.quickFix && (
                    <button
                      onClick={() => applyQuickFix(issue.quickFix, issue.variable)}
                      className="shrink-0 font-medium px-2 py-0.5 rounded bg-amber-200 dark:bg-amber-900/80 text-amber-900 dark:text-amber-200 hover:bg-amber-300 transition-colors"
                    >
                      Fix
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ATTACHMENTS LIST */}
        {(promptState.attachments || []).length > 0 && (
          <div className="flex flex-wrap gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 text-xs">
            {promptState.attachments.map((att, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1.5 px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                <FileText size={12} className="text-indigo-500" />
                <span className="font-mono text-[11px] max-w-[140px] truncate">{att.name}</span>
                <button
                  onClick={() => removeAttachment(idx)}
                  className="text-slate-400 hover:text-rose-500 ml-1"
                  title="Remove attachment"
                  aria-label={`Remove attachment ${att.name}`}
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* PRO MODE: Tab Content */}
        {mode === 'pro' && (
          <div className="flex-1 flex flex-col min-h-0">
            {/* SYSTEM PROMPT TAB */}
            {editorTab === 'system' && (
              <div className="flex-1 flex flex-col min-h-0 space-y-1">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>System instructions define persona, tone, guardrails, and boundaries.</span>
                  <span>Supports &lt;instructions&gt; XML tags</span>
                </div>
                <AutoGrowTextarea
                  value={promptState.systemPrompt || ''}
                  onChange={(e) => onChange({ ...promptState, systemPrompt: e.target.value })}
                  minRows={8}
                  placeholder={`<instructions>\nYou are an elite software architect and security auditor.\nAnalyze code for vulnerabilities, edge case errors, and async performance.\nDo not assume missing context; verify from first principles.\n</instructions>`}
                  className="w-full min-h-[180px] font-mono text-xs p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden leading-relaxed"
                />
              </div>
            )}

            {/* USER PROMPT TAB */}
            {editorTab === 'user' && (
              <div className="flex-1 flex flex-col min-h-0 space-y-1">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>User request and context. Use {"{{variable_name}}"} for dynamic inputs.</span>
                  <span>Supports &lt;context&gt; tags</span>
                </div>
                <AutoGrowTextarea
                  value={promptState.userPrompt || ''}
                  onChange={(e) => onChange({ ...promptState, userPrompt: e.target.value })}
                  minRows={8}
                  placeholder={`<context>\nUser Query: {{user_query}}\nTarget Language: {{language}}\n</context>\n\n<task>\nRefactor and optimize the above code snippet with line-by-line justification.\n</task>`}
                  className="w-full min-h-[180px] font-mono text-xs p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden leading-relaxed"
                />
              </div>
            )}

            {/* FEW-SHOT EXAMPLES TAB */}
            {editorTab === 'fewshot' && (
              <div className="flex-1 flex flex-col min-h-0 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">
                    Pair input/output examples to anchor model formatting and reasoning.
                  </span>
                  <button
                    onClick={addFewShot}
                    className="flex items-center gap-1 text-xs px-2 py-1 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-medium hover:bg-indigo-100"
                  >
                    <Plus size={12} />
                    <span>Add Pair</span>
                  </button>
                </div>
                {(!promptState.fewShotExamples || promptState.fewShotExamples.length === 0) ? (
                  <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                    No few-shot pairs added yet. Click "Add Pair" to guide model responses.
                  </div>
                ) : (
                  <div className="space-y-3 overflow-y-auto">
                    {promptState.fewShotExamples.map((ex, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            Example #{idx + 1}
                          </span>
                          <button
                            onClick={() => removeFewShot(idx)}
                            className="text-slate-400 hover:text-rose-500"
                            title="Remove few-shot example"
                            aria-label={`Remove few-shot example ${idx + 1}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono">
                          <div>
                            <label className="text-[10px] text-slate-500 uppercase font-sans">Input Example</label>
                            <AutoGrowTextarea
                              value={ex.input || ''}
                              onChange={(e) => updateFewShot(idx, 'input', e.target.value)}
                              minRows={3}
                              className="w-full text-xs p-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-hidden"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-500 uppercase font-sans">Expected Output</label>
                            <AutoGrowTextarea
                              value={ex.output || ''}
                              onChange={(e) => updateFewShot(idx, 'output', e.target.value)}
                              minRows={3}
                              className="w-full text-xs p-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-hidden"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* CHAINING WORKFLOW TAB */}
            {editorTab === 'chain' && (
              <div className="flex-1 flex flex-col min-h-0 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">
                    Sequential steps. Reference previous outputs via {"{{step_1_output}}"}, etc.
                  </span>
                  <button
                    onClick={addChainStep}
                    className="flex items-center gap-1 text-xs px-2 py-1 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-medium hover:bg-indigo-100"
                  >
                    <Plus size={12} />
                    <span>Add Step</span>
                  </button>
                </div>
                {(!promptState.chainSteps || promptState.chainSteps.length === 0) ? (
                  <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                    No workflow steps defined. Add steps to orchestrate multi-step pipeline workflows.
                  </div>
                ) : (
                  <div className="space-y-3 overflow-y-auto">
                    {promptState.chainSteps.map((step, idx) => (
                      <div
                        key={step.id || idx}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <input
                            type="text"
                            value={step.name || `Step ${idx + 1}`}
                            onChange={(e) => updateChainStep(idx, 'name', e.target.value)}
                            className="font-semibold text-slate-800 dark:text-slate-200 bg-transparent border-none focus:outline-hidden"
                          />
                          <button
                            onClick={() => removeChainStep(idx)}
                            className="text-slate-400 hover:text-rose-500"
                            title="Remove workflow step"
                            aria-label={`Remove step ${idx + 1}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <AutoGrowTextarea
                          value={step.prompt || ''}
                          onChange={(e) => updateChainStep(idx, 'prompt', e.target.value)}
                          minRows={3}
                          placeholder={`Step prompt instructions... e.g. "Review {{step_${idx}_output}} for bugs"`}
                          className="w-full font-mono text-xs p-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-hidden"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {/* COMPILED PREVIEW TAB */}
            {editorTab === 'preview' && (
              <div className="flex-1 flex flex-col min-h-0 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-slate-500">
                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      value={dialect}
                      onChange={(e) => setDialect(e.target.value)}
                      aria-label="Target prompt dialect"
                      title="Convert compiled prompt offline to target model dialect"
                      className="dialect-select text-slate-700 dark:text-zinc-200"
                    >
                      {PROMPT_DIALECTS.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                    <span className="tabular-nums font-mono text-slate-600 dark:text-zinc-400">
                      {compiledPrompt.length} chars · ~{compiledTokens} tokens
                    </span>
                  </div>
                  <button
                    onClick={handleCopyPrompt}
                    disabled={!compiledPrompt}
                    className="flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-indigo-500/12 text-[#6366f1] dark:text-[#a5b4fc] font-medium hover:bg-indigo-500/20 disabled:opacity-40"
                  >
                    {copiedPrompt ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedPrompt ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
                <TokenBreakdownBar breakdown={tokenBreakdown} />
                <pre
                  key={`${dialect}-${compiledPrompt.length}-${activeVar || ''}`}
                  className="preview-flash w-full flex-1 min-h-[220px] font-mono text-xs p-3 rounded-lg border border-[var(--border-subtle)] studio-surface text-slate-900 dark:text-zinc-100 overflow-y-auto whitespace-pre-wrap leading-relaxed select-text"
                >
                  <CompiledPreviewContent
                    text={compiledPrompt}
                    activeVar={activeVar}
                    onSelectVar={focusVariableInput}
                  />
                </pre>
              </div>
            )}
          </div>
        )}

        {/* GUIDED MODE: Field by Field form */}
        {mode === 'guided' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <div className="flex items-center gap-1 text-xs">
                {[
                  { id: false, label: 'Guided Builder' },
                  { id: true, label: 'Compiled Preview', icon: Eye },
                ].map((tab) => {
                  const active = showGuidedPreview === tab.id;
                  const TabIcon = tab.icon;
                  return (
                    <button
                      key={String(tab.id)}
                      onClick={() => setShowGuidedPreview(tab.id)}
                      className={`relative flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
                        active
                          ? 'text-[#6366f1] dark:text-[#a5b4fc]'
                          : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="editor-guided-pill"
                          transition={EDITOR_SPRING}
                          className="absolute inset-0 rounded-md bg-indigo-500/12 border border-indigo-500/25"
                        />
                      )}
                      {TabIcon && <TabIcon size={12} className="relative z-10" />}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
              {showGuidedPreview && (
                <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono text-slate-500">
                  <select
                    value={dialect}
                    onChange={(e) => setDialect(e.target.value)}
                    aria-label="Target prompt dialect"
                    title="Convert compiled prompt offline to target model dialect"
                    className="dialect-select font-sans text-slate-700 dark:text-zinc-200"
                  >
                    {PROMPT_DIALECTS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                  <span className="tabular-nums">{compiledPrompt.length} chars · ~{compiledTokens} tokens</span>
                  <button
                    onClick={handleCopyPrompt}
                    disabled={!compiledPrompt}
                    className="flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-indigo-500/12 text-[#6366f1] dark:text-[#a5b4fc] font-sans font-medium hover:bg-indigo-500/20 disabled:opacity-40"
                  >
                    {copiedPrompt ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedPrompt ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
              )}
            </div>

            {showGuidedPreview ? (
              <div className="space-y-2">
                <TokenBreakdownBar breakdown={tokenBreakdown} />
                <pre
                  key={`${dialect}-${compiledPrompt.length}-${activeVar || ''}`}
                  className="preview-flash w-full min-h-[260px] font-mono text-xs p-3 rounded-lg border border-[var(--border-subtle)] studio-surface text-slate-900 dark:text-zinc-100 overflow-y-auto whitespace-pre-wrap leading-relaxed select-text"
                >
                  <CompiledPreviewContent
                    text={compiledPrompt}
                    activeVar={activeVar}
                    onSelectVar={focusVariableInput}
                  />
                </pre>
              </div>
            ) : (
              <>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Role & Persona
              </label>
              <input
                type="text"
                value={promptState.role || ''}
                onChange={(e) => onChange({ ...promptState, role: e.target.value })}
                placeholder="e.g. Senior Staff Database Architect"
                className="w-full text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Goal & Objective
              </label>
              <AutoGrowTextarea
                value={promptState.goal || ''}
                onChange={(e) => onChange({ ...promptState, goal: e.target.value })}
                minRows={3}
                placeholder="What must the AI accomplish? Use {{variables}} for user inputs."
                className="w-full text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Context & Background
              </label>
              <AutoGrowTextarea
                value={promptState.context || ''}
                onChange={(e) => onChange({ ...promptState, context: e.target.value })}
                minRows={3}
                placeholder="Technical environment, data schema, or business constraints..."
                className="w-full text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Constraints & Negative Instructions
              </label>
              <AutoGrowTextarea
                value={promptState.constraints || ''}
                onChange={(e) => onChange({ ...promptState, constraints: e.target.value })}
                minRows={3}
                placeholder="e.g. Do not use external libraries. Output only standard markdown."
                className="w-full text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tone & Style
              </label>
              <input
                type="text"
                value={promptState.tone || ''}
                onChange={(e) => onChange({ ...promptState, tone: e.target.value })}
                placeholder="e.g. Concise, technical, objective, zero conversational filler"
                className="w-full text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
              />
            </div>
              </>
            )}
          </div>
        )}

        {/* DYNAMIC VARIABLE INPUT FORM */}
        {detectedVars.length > 0 && (
          <div className="p-3 rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-300 flex items-center gap-1.5">
                <Code size={13} className="text-indigo-500" />
                Live Dynamic Variables ({detectedVars.length})
              </span>
              <button
                onClick={() => setShowVariableDrawer(!showVariableDrawer)}
                className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {showVariableDrawer ? 'Hide Inputs' : 'Show Inputs'}
              </button>
            </div>

            <AnimatePresence initial={false}>
              {showVariableDrawer && (
                <motion.div
                  key="var-drawer"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={EDITOR_SPRING}
                  style={{ overflow: 'hidden' }}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 pb-0.5">
                    {detectedVars.map((v) => (
                      <div key={v} className="space-y-0.5">
                        <label
                          className={`text-[10px] font-mono font-medium transition-colors ${
                            activeVar === v
                              ? 'text-[#6366f1] dark:text-[#a5b4fc]'
                              : 'text-indigo-800 dark:text-indigo-300'
                          }`}
                        >
                          {"{{" + v + "}}"}
                        </label>
                        <input
                          ref={(el) => {
                            varInputRefs.current[v] = el;
                          }}
                          type="text"
                          value={variableValues[v] || ''}
                          onChange={(e) => onVariableChange(v, e.target.value)}
                          onFocus={() => setActiveVar(v)}
                          onBlur={() => setActiveVar((prev) => (prev === v ? null : prev))}
                          onMouseEnter={() => setActiveVar(v)}
                          onMouseLeave={() => setActiveVar((prev) => (prev === v ? null : prev))}
                          placeholder={`Value for ${v}...`}
                          className={`w-full text-xs px-2.5 py-1.5 rounded border bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 focus:outline-hidden transition-all ${
                            activeVar === v
                              ? 'border-[#7c6cf0] ring-1 ring-[#7c6cf0]/40'
                              : 'border-indigo-200 dark:border-indigo-800/80'
                          }`}
                        />
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Sleek Frosted-Glass Bottom Action Dock */}
      <div className="editor-bottom-dock sticky bottom-0 z-20 flex items-center justify-between gap-2 flex-wrap px-3 py-2 shrink-0">
        {/* Left: Score Ring + Live Token Readout */}
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`tabular-nums text-[11px] font-mono px-2 py-0.5 rounded-full flex items-center gap-1.5 border shrink-0 transition-colors duration-300 ${
              linterResult.passed
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
            }`}
            title="Guardrail Quality & Security Score"
          >
            <ScoreRing score={linterResult.score} passed={linterResult.passed} />
            <span>{linterResult.score}/100</span>
          </span>
          <span className="tabular-nums text-[11px] font-mono text-slate-500 dark:text-zinc-400 whitespace-nowrap">
            ~{compiledTokens} tok
            <span className="pane-btn-label"> · {compiledPrompt.length} chars</span>
          </span>
        </div>

        {/* Right: Dialect Selector + Primary Copy Prompt + Secondary Test Run */}
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          <select
            value={dialect}
            onChange={(e) => setDialect(e.target.value)}
            aria-label="Output prompt dialect"
            title="Choose offline format dialect for Copy Prompt"
            className="dialect-select text-slate-700 dark:text-zinc-200"
          >
            {PROMPT_DIALECTS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>

          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={handleCopyPrompt}
            disabled={!compiledPrompt}
            title="Copy Compiled Prompt (Cmd/Ctrl + Shift + C)"
            aria-label="Copy Compiled Prompt"
            className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-md text-white shadow-xs transition-colors disabled:opacity-50 shrink-0 whitespace-nowrap ${
              copiedPrompt
                ? 'copied-pulse bg-emerald-600 hover:bg-emerald-600'
                : 'bg-[#6366f1] hover:bg-[#5558e6] dark:bg-[#7c6cf0] dark:hover:bg-[#6d5ce7]'
            }`}
          >
            <AnimatePresence mode="wait" initial={false}>
              {copiedPrompt ? (
                <motion.span
                  key="copied"
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: 0.12 }}
                  className="flex items-center gap-1.5"
                >
                  <Check size={13} />
                  <span>Copied!</span>
                </motion.span>
              ) : (
                <motion.span
                  key="copy"
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: 0.12 }}
                  className="flex items-center gap-1.5"
                >
                  <Copy size={13} />
                  <span>Copy Prompt</span>
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={onRun}
            disabled={isGenerating}
            title="Test Run Prompt via API (Cmd/Ctrl + Enter)"
            aria-label="Test Run Prompt"
            className="flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-md border border-[var(--border-subtle)] studio-surface text-slate-700 dark:text-zinc-200 hover:border-[var(--border-strong)] transition-colors disabled:opacity-50 shrink-0 whitespace-nowrap"
          >
            <Play size={13} className={isGenerating ? 'animate-pulse text-[#7c6cf0]' : 'text-[#7c6cf0]'} />
            <span>{isGenerating ? 'Streaming...' : 'Test Run'}</span>
          </motion.button>
        </div>
      </div>
    </div>
  );
}
