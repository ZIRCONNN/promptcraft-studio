import React, { useState, useMemo } from 'react';
import { X, Copy, Check, FileCode } from 'lucide-react';
import { generateCodeSnippets, assemblePrompt } from '../lib/promptUtils';

export default function ExportCodeModal({
  isOpen,
  onClose,
  promptState,
  variableValues,
  modelParams,
}) {
  const [lang, setLang] = useState('typescript'); // 'typescript' | 'python' | 'curl'
  const [copied, setCopied] = useState(false);

  const snippets = useMemo(() => {
    const promptText = assemblePrompt(promptState, variableValues);
    return generateCodeSnippets({
      promptText,
      systemPrompt: promptState.systemPrompt,
      targetModel: modelParams.model || 'gemini-3.8-flash',
      temperature: modelParams.temperature ?? 0.7,
      topP: modelParams.topP ?? 0.95,
      jsonSchema: promptState.jsonSchema,
    });
  }, [promptState, variableValues, modelParams]);

  const activeSnippet = snippets[lang] || '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeSnippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn('Copy error:', err);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[85vh] animate-in fade-in-0 zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <FileCode size={16} className="text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Export Production SDK Code
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X size={16} />
          </button>
        </div>

        {/* Language Tabs & Copy */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium">
          <div className="flex gap-1 bg-slate-200 dark:bg-slate-800 p-0.5 rounded">
            <button
              onClick={() => setLang('typescript')}
              className={`px-3 py-1 rounded transition-all ${
                lang === 'typescript'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              TypeScript
            </button>
            <button
              onClick={() => setLang('python')}
              className={`px-3 py-1 rounded transition-all ${
                lang === 'python'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Python
            </button>
            <button
              onClick={() => setLang('curl')}
              className={`px-3 py-1 rounded transition-all ${
                lang === 'curl'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              cURL
            </button>
          </div>

          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-2xs transition-colors"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? 'Copied!' : 'Copy Code'}</span>
          </button>
        </div>

        {/* Code Snippet Display */}
        <div className="flex-1 p-4 overflow-y-auto bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed">
          <pre className="whitespace-pre-wrap select-text">{activeSnippet}</pre>
        </div>

        {/* Footer info */}
        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-[11px] text-slate-500 flex items-center justify-between">
          <span>Target Model: <strong>{modelParams.model || 'gemini-3.8-flash'}</strong></span>
          <span>Configured with current parameters and variable values</span>
        </div>
      </div>
    </div>
  );
}
