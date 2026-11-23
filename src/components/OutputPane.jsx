import React, { useState } from 'react';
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
} from 'lucide-react';
import { renderMarkdown } from '../lib/renderMarkdown';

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
}) {
  const [copied, setCopied] = useState(false);
  const [sentContext, setSentContext] = useState(false);
  const [copiedMidjourney, setCopiedMidjourney] = useState(false);
  const [viewMode, setViewMode] = useState('formatted'); // 'formatted' | 'raw'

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

  return (
    <div className="flex flex-col flex-1 h-full min-w-0 bg-slate-50/50 dark:bg-slate-950">
      {/* Output Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-900/60">
        <div className="flex items-center gap-2">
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
        <div className="flex items-center gap-1.5">
          {/* A/B Arena Toggle */}
          <button
            onClick={onToggleAbMode}
            className={`flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border font-medium transition-colors ${
              isAbMode
                ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
            title="Toggle Side-by-Side Model Arena"
          >
            <Columns size={13} />
            <span className="hidden sm:inline">A/B Arena</span>
          </button>

          {/* Formatted vs Raw */}
          <div className="flex bg-slate-200 dark:bg-slate-800 p-0.5 rounded text-[11px] font-medium">
            <button
              onClick={() => setViewMode('formatted')}
              className={`px-2 py-0.5 rounded transition-all ${
                viewMode === 'formatted'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Rich
            </button>
            <button
              onClick={() => setViewMode('raw')}
              className={`px-2 py-0.5 rounded transition-all ${
                viewMode === 'raw'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Raw
            </button>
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
              className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium transition-colors disabled:opacity-30"
              title="Append output into <previous_output> block in prompt editor"
              aria-label="Send Output to Prompt Context"
            >
              {sentContext ? <Check size={13} className="text-emerald-500" /> : <ArrowDownToLine size={13} />}
              <span className="hidden sm:inline">Send to Context</span>
            </button>
          )}

          {/* Midjourney Action */}
          {targetModel === 'Midjourney' && (
            <button
              onClick={handleCopyMidjourney}
              className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 font-medium hover:bg-purple-100 transition-colors"
              title="Copy /imagine prompt: formatted for Midjourney"
            >
              {copiedMidjourney ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
              <span>Copy for Midjourney</span>
            </button>
          )}

          {/* Export Code Modal */}
          <button
            onClick={onOpenExportModal}
            className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium transition-colors"
            title="Export Production SDK Code"
          >
            <FileCode size={13} />
            <span className="hidden md:inline">Export Code</span>
          </button>
        </div>
      </div>

      {/* Main Stream Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* If A/B Arena is active, split into two panes */}
        {isAbMode ? (
          <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 overflow-y-auto">
            {/* Arena Variant A */}
            <div className="flex flex-col min-h-[250px] p-3 space-y-2">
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

            {/* Arena Variant B */}
            <div className="flex flex-col min-h-[250px] p-3 space-y-2">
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
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-400 space-y-2">
                <Terminal size={28} className="text-slate-300 dark:text-slate-700" />
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Ready to execute prompt.
                </p>
                <p className="text-[11px] max-w-xs text-slate-400 dark:text-slate-500">
                  Click <strong className="text-indigo-500">Run Prompt</strong> or press{' '}
                  <kbd className="px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-mono">
                    Cmd/Ctrl + Enter
                  </kbd>{' '}
                  to stream responses in real time.
                </p>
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
      <div className="flex flex-wrap items-center justify-between px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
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
