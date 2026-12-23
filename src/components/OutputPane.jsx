import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Copy,
  Check,
  Square,
  Columns,
  Terminal,
  Clock,
  Coins,
  Cpu,
  Layers,
  FileCode,
  ArrowDownToLine,
  Maximize2,
  Minimize2,
  PanelRightClose,
  Sparkles,
  Command,
  MoreHorizontal,
} from 'lucide-react';
import { renderMarkdown } from '../lib/renderMarkdown';

const OUTPUT_SPRING = { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 };
const AB_SPLIT_KEY = 'promptcraft_ab_split';

function readAbSplit() {
  try {
    const val = Number(localStorage.getItem(AB_SPLIT_KEY));
    if (Number.isFinite(val) && val >= 25 && val <= 75) return val;
  } catch {
    // storage blocked
  }
  return 50;
}

export default function OutputPane({
  output = '',
  isStreaming = false,
  error = null,
  telemetry = {},
  onStop,
  onOpenExportModal,
  isAbMode = false,
  onToggleAbMode,
  variantBOutput = '',
  variantBTelemetry = {},
  isVariantBStreaming = false,
  modelA = 'gemini-3.8-flash',
  modelB = 'gpt-4o',
  targetModel = '',
  promptText = '',
  onSendToContext,
  isMaximized = false,
  onToggleMaximize,
  onCollapse,
  onDraggingChange,
  onOpenPalette,
  onCopyPromptOffline,
  onLoadStarter,
}) {
  const [copied, setCopied] = useState(false);
  const [sentContext, setSentContext] = useState(false);
  const [copiedMidjourney, setCopiedMidjourney] = useState(false);
  const [viewMode, setViewMode] = useState('formatted'); // 'formatted' | 'raw'
  const [abSplitPct, setAbSplitPct] = useState(readAbSplit);
  const [isDraggingAb, setIsDraggingAb] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef(null);
  const arenaRef = useRef(null);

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

  useEffect(() => {
    try {
      localStorage.setItem(AB_SPLIT_KEY, String(Math.round(abSplitPct)));
    } catch {
      // storage blocked
    }
  }, [abSplitPct]);

  const handleAbPointerDown = useCallback(
    (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      setIsDraggingAb(true);
      if (onDraggingChange) onDraggingChange(true);

      const handleMove = (moveEvent) => {
        if (!arenaRef.current) return;
        const rect = arenaRef.current.getBoundingClientRect();
        if (rect.width <= 0) return;
        const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
        setAbSplitPct(Math.min(75, Math.max(25, pct)));
      };

      const handleUp = () => {
        setIsDraggingAb(false);
        if (onDraggingChange) onDraggingChange(false);
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
      };

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
    },
    [onDraggingChange]
  );

  const handleCopy = async (textToCopy) => {
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn('Copy failed:', err);
    }
  };

  const handleCopyMidjourney = async () => {
    try {
      const mjCommand = promptText.startsWith('/imagine') ? promptText : `/imagine prompt: ${promptText}`;
      await navigator.clipboard.writeText(mjCommand);
      setCopiedMidjourney(true);
      setTimeout(() => setCopiedMidjourney(false), 2000);
    } catch (err) {
      console.warn('Copy Midjourney failed:', err);
    }
  };

  const handleSendToContext = () => {
    if (!output || !onSendToContext) return;
    onSendToContext(output);
    setSentContext(true);
    setTimeout(() => setSentContext(false), 2000);
  };

  const activeStreaming = isStreaming || isVariantBStreaming;

  return (
    <div className="output-pane-root flex flex-col flex-1 h-full min-w-0 bg-slate-50/50 dark:bg-slate-950">
      {/* Output Header */}
      <div className="relative z-20 studio-chrome flex items-center justify-between gap-2 px-3 py-2 border-b">
        {activeStreaming && <div className="stream-shimmer-bar" aria-hidden="true" />}
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Terminal size={14} className="text-indigo-500" />
            Execution Console
          </span>
          {isStreaming && (
            <span className="flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-ping" />
              Streaming tokens...
            </span>
          )}
        </div>

        {/* View Mode & Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* A/B Arena Toggle */}
          <button
            onClick={onToggleAbMode}
            className={`pane-secondary-inline flex items-center gap-1 text-xs px-2 py-1 rounded-md border font-medium transition-colors ${
              isAbMode
                ? 'border-[#7c6cf0] bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                : 'border-[var(--border-subtle)] studio-surface text-slate-600 dark:text-zinc-300 hover:border-[var(--border-strong)]'
            }`}
            title="Toggle Side-by-Side Model Arena"
            aria-label="Toggle A/B Arena"
          >
            <Columns size={13} />
            <span className="pane-btn-label">A/B Arena</span>
          </button>

          {/* Formatted vs Raw with gliding layoutId pill */}
          <div className="flex bg-slate-200/80 dark:bg-zinc-900/90 p-0.5 rounded-md text-[11px] font-medium border border-[var(--border-subtle)]">
            {[
              { id: 'formatted', label: 'Rich' },
              { id: 'raw', label: 'Raw' },
            ].map((item) => {
              const active = viewMode === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setViewMode(item.id)}
                  className={`relative px-2 py-0.5 rounded transition-colors ${
                    active
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="output-view-pill"
                      transition={OUTPUT_SPRING}
                      className="absolute inset-0 rounded bg-white dark:bg-[#1e1e26] shadow-2xs border border-[var(--border-subtle)]"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Stop Button */}
          {isStreaming && (
            <button
              onClick={onStop}
              className="flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 font-medium hover:bg-rose-100"
            >
              <Square size={12} className="fill-rose-500" />
              <span>Stop</span>
            </button>
          )}

          {/* Copy Button */}
          <button
            onClick={() => handleCopy(output)}
            disabled={!output}
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors disabled:opacity-30"
            title="Copy Output"
            aria-label="Copy Output to Clipboard"
          >
            {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
          </button>

          {/* Send to Context Button */}
          {onSendToContext && (
            <button
              onClick={handleSendToContext}
              disabled={!output}
              className="pane-secondary-inline flex items-center gap-1 text-xs px-2 py-1 rounded-md border border-[var(--border-subtle)] studio-surface text-slate-700 dark:text-zinc-200 hover:border-[var(--border-strong)] font-medium transition-colors disabled:opacity-30"
              title="Append output into <previous_output> block in prompt editor"
              aria-label="Send Output to Prompt Context"
            >
              {sentContext ? <Check size={13} className="text-emerald-500" /> : <ArrowDownToLine size={13} />}
              <span className="pane-btn-label">Send to Context</span>
            </button>
          )}

          {/* Midjourney Action */}
          {targetModel === 'Midjourney' && (
            <button
              onClick={handleCopyMidjourney}
              className="pane-secondary-inline flex items-center gap-1 text-xs px-2 py-1 rounded-md bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/25 font-medium hover:bg-purple-500/20 transition-colors"
              title="Copy /imagine prompt: formatted for Midjourney"
            >
              {copiedMidjourney ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
              <span className="pane-btn-label">Midjourney</span>
            </button>
          )}

          {/* Export Code Modal */}
          <button
            onClick={onOpenExportModal}
            className="pane-secondary-inline flex items-center gap-1 text-xs px-2 py-1 rounded-md border border-[var(--border-subtle)] studio-surface text-slate-700 dark:text-zinc-200 hover:border-[var(--border-strong)] font-medium transition-colors"
            title="Export Production SDK Code"
            aria-label="Export Production SDK Code"
          >
            <FileCode size={13} />
            <span className="pane-btn-label">Export Code</span>
          </button>

          {/* ⋯ More Overflow Menu (shown below 440px pane width) */}
          <div ref={moreMenuRef} className="relative pane-more-trigger">
            <button
              type="button"
              onClick={() => setMoreMenuOpen((prev) => !prev)}
              title="More console actions"
              aria-label="More console actions"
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
                    onClick={() => { setMoreMenuOpen(false); onToggleAbMode(); }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  >
                    <Columns size={13} />
                    <span>{isAbMode ? 'Exit A/B Arena' : 'A/B Arena'}</span>
                  </button>
                  {onSendToContext && (
                    <button
                      type="button"
                      disabled={!output}
                      onClick={() => { setMoreMenuOpen(false); handleSendToContext(); }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-40"
                    >
                      <ArrowDownToLine size={13} />
                      <span>Send to Context</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { setMoreMenuOpen(false); onOpenExportModal(); }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  >
                    <FileCode size={13} />
                    <span>Export Code</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Maximize / Restore Output Pane */}
          {onToggleMaximize && (
            <button
              type="button"
              onClick={onToggleMaximize}
              className="hidden md:inline-flex p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
              title={isMaximized ? 'Restore Split Layout' : 'Maximize Execution Console'}
              aria-label={isMaximized ? 'Restore Split Layout' : 'Maximize Execution Console'}
            >
              {isMaximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          )}

          {/* Collapse Output Pane */}
          {onCollapse && !isMaximized && (
            <button
              type="button"
              onClick={onCollapse}
              className="hidden md:inline-flex p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
              title="Collapse Execution Console"
              aria-label="Collapse Execution Console"
            >
              <PanelRightClose size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Main Stream Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* If A/B Arena is active, split into two resizable panes */}
        {isAbMode ? (
          <div
            ref={arenaRef}
            className="flex-1 flex flex-col md:flex-row min-w-0 min-h-0 overflow-y-auto md:overflow-hidden"
          >
            {/* Arena Variant A */}
            <div
              className="ide-pane flex flex-col min-h-[250px] min-w-0 p-3 space-y-2 border-b md:border-b-0 border-slate-200 dark:border-slate-800"
              style={{ flex: `0 0 ${abSplitPct}%` }}
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 pb-1 border-b border-slate-200 dark:border-slate-800">
                <span>Variant A ({modelA})</span>
                <span className="font-mono text-[11px] text-slate-400">
                  {telemetry.durationMs ? `${telemetry.durationMs}ms` : ''}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto font-mono text-xs text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                {output || (
                  <span className="text-slate-400 italic">Run prompt to test Variant A...</span>
                )}
              </div>
            </div>

            {/* Draggable A/B Arena Divider */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize Variant A and Variant B panes"
              title="Drag to resize • Double-click to reset to 50/50"
              data-dragging={isDraggingAb ? 'true' : 'false'}
              onPointerDown={handleAbPointerDown}
              onDoubleClick={() => setAbSplitPct(50)}
              className="split-handle hidden md:flex border-l border-slate-200 dark:border-slate-800"
            />

            {/* Arena Variant B */}
            <div className="ide-pane flex-1 flex flex-col min-h-[250px] min-w-0 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 pb-1 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5">
                  <span>Variant B ({modelB})</span>
                  {isVariantBStreaming && (
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-ping" />
                  )}
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  {variantBTelemetry.durationMs ? `${variantBTelemetry.durationMs}ms` : ''}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto font-mono text-xs text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                {variantBOutput || (
                  <span className="text-slate-400 italic">Variant B comparative output...</span>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Standard Single Output View */
          <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-4">
            {error ? (
              <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-mono space-y-1">
                <span className="font-semibold font-sans">Execution Error:</span>
                <p>{error}</p>
              </div>
            ) : !output ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-400 dark:text-zinc-500 space-y-3">
                <div className="w-11 h-11 rounded-2xl studio-elevated border flex items-center justify-center">
                  <Terminal size={20} className="text-[#7c6cf0]" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                    Execution Console ready
                  </p>
                  <p className="text-[11px] max-w-xs text-slate-500 dark:text-zinc-400">
                    Press <kbd className="studio-kbd">⌘↵</kbd> to stream a live test run, or craft and copy offline with zero API calls.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {onLoadStarter && (
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={onLoadStarter}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 rounded-lg studio-surface border text-slate-700 dark:text-zinc-200 hover:border-[#7c6cf0]/60 transition-colors"
                    >
                      <Sparkles size={12} className="text-[#7c6cf0]" />
                      <span>Load starter template</span>
                    </motion.button>
                  )}
                  {onOpenPalette && (
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={onOpenPalette}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 rounded-lg studio-surface border text-slate-700 dark:text-zinc-200 hover:border-[#7c6cf0]/60 transition-colors"
                    >
                      <Command size={12} className="text-slate-400" />
                      <span>Press ⌘K for commands</span>
                    </motion.button>
                  )}
                  {onCopyPromptOffline && (
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={onCopyPromptOffline}
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 rounded-lg studio-surface border text-slate-700 dark:text-zinc-200 hover:border-[#7c6cf0]/60 transition-colors"
                    >
                      <Copy size={12} className="text-slate-400" />
                      <span>Copy Prompt offline</span>
                    </motion.button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto font-mono text-xs text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-relaxed select-text">
                {viewMode === 'formatted' ? renderMarkdown(output) : output}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Telemetry Status Bar */}
      <div className="studio-chrome tabular-nums flex flex-wrap items-center justify-between px-3 py-1.5 border-t text-[11px] text-slate-500 dark:text-zinc-400 font-mono">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1" title="Generation Latency">
            <Clock size={12} className="text-indigo-500" />
            {telemetry.durationMs ? `${telemetry.durationMs}ms` : '0ms'}
          </span>
          <span className="flex items-center gap-1" title="Tokens generated per second">
            <Cpu size={12} className="text-emerald-500" />
            {telemetry.tokensPerSecond ? `${telemetry.tokensPerSecond} tps` : '—'}
          </span>
          <span className="flex items-center gap-1" title="Input / Output Tokens">
            <Layers size={12} className="text-amber-500" />
            {telemetry.totalTokens
              ? `${telemetry.inputTokens} in / ${telemetry.outputTokens} out`
              : '0 tokens'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {telemetry.fallbackModel && (
            <span
              className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
              title={`Served by fallback model ${telemetry.fallbackModel} due to high upstream demand`}
            >
              Fallback: {telemetry.fallbackModel}
            </span>
          )}
          <span className="flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300" title="Estimated USD Cost">
            <Coins size={12} className="text-indigo-500" />
            Est: {telemetry.estimatedCost || '$0.0000'}
          </span>
        </div>
      </div>
    </div>
  );
}
