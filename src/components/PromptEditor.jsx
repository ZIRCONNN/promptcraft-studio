import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Play,
  Save,
  Wand2,
  Share2,
  FileText,
  Code,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Plus,
  Trash2,
  X,
  Paperclip,
  Copy,
  Check,
  Eye,
} from 'lucide-react';
import { detectVariables, lintPromptGuardrails, compileFinalPrompt, estimateTokens } from '../lib/promptUtils';

export default function PromptEditor({
  promptState,
  onChange,
  onRun,
  onSave,
  onCritique,
  onShare,
  isGenerating,
  mode = 'pro', // 'pro' | 'guided'
  onModeToggle,
  variableValues,
  onVariableChange,
}) {
  const [editorTab, setEditorTab] = useState('system'); // 'system' | 'user' | 'fewshot' | 'chain' | 'preview'
  const [showGuidedPreview, setShowGuidedPreview] = useState(false);
  const [showVariableDrawer, setShowVariableDrawer] = useState(true);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const compiledPrompt = useMemo(
    () => compileFinalPrompt(promptState, variableValues),
    [promptState, variableValues]
  );

  const compiledTokens = useMemo(
    () => estimateTokens(compiledPrompt),
    [compiledPrompt]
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

  const handleDrop = (e) => {
    e.preventDefault();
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
    <div className="flex flex-col flex-1 h-full min-w-0 bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800">
      {/* Editor Header / Action Bar */}
      <div className="editor-header flex items-center justify-between gap-3 flex-wrap px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
        {/* Left Side: Title Container */}
        <div className="editor-title-container flex items-center min-w-0 flex-1 sm:flex-[1_1_200px]">
          <input
            type="text"
            value={promptState.title || ''}
            onChange={(e) => onChange({ ...promptState, title: e.target.value })}
            placeholder="Prompt Title..."
            className="editor-title-input w-full text-sm font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-none focus:outline-hidden focus:ring-0 truncate overflow-hidden text-ellipsis whitespace-nowrap"
          />
        </div>

        {/* Right Side: Controls Container */}
        <div className="editor-controls-container flex items-center gap-2 flex-wrap shrink-0">
          {/* Quality & Security Score Badge */}
          <span
            className={`text-[11px] font-mono px-2 py-0.5 rounded-full flex items-center gap-1 border shrink-0 ${
              linterResult.passed
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                : 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800'
            }`}
            title="Guardrail Quality & Security Score"
          >
            {linterResult.passed ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
            Score: {linterResult.score}/100
          </span>

          {/* Mode switch */}
          <button
            onClick={onModeToggle}
            className="text-xs px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium transition-colors shrink-0"
          >
            {mode === 'pro' ? 'Pro IDE Mode' : 'Guided Mode'}
          </button>

          {/* Critique & Upgrade */}
          <button
            onClick={onCritique}
            disabled={isGenerating}
            title="AI Prompt Diagnostic & Auto-Optimizer"
            className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900/60 font-medium transition-colors shrink-0"
          >
            <Wand2 size={13} />
            <span className="hidden sm:inline">Critique & Upgrade</span>
            <span className="sm:hidden">Critique</span>
          </button>

          {/* Share Link */}
          <button
            onClick={onShare}
            title="Generate Shareable URL State Link"
            aria-label="Share Prompt State"
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <Share2 size={15} />
          </button>

          {/* Save Snapshot */}
          <button
            onClick={onSave}
            title="Save Snapshot to Library (Cmd/Ctrl + S)"
            aria-label="Save Snapshot to Library"
            className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium transition-colors shrink-0"
          >
            <Save size={13} />
            <span className="hidden sm:inline">Save</span>
          </button>

          {/* Copy Prompt (Primary Action) */}
          <button
            onClick={handleCopyPrompt}
            disabled={!compiledPrompt}
            title="Copy Compiled Prompt (Cmd/Ctrl + Shift + C)"
            aria-label="Copy Compiled Prompt"
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs transition-all active:scale-95 disabled:opacity-50 shrink-0"
          >
            {copiedPrompt ? <Check size={13} /> : <Copy size={13} />}
            <span>{copiedPrompt ? 'Copied!' : 'Copy Prompt'}</span>
          </button>

          {/* Test Run (Secondary Action) */}
          <button
            onClick={onRun}
            disabled={isGenerating}
            title="Test Run Prompt via API (Cmd/Ctrl + Enter)"
            aria-label="Test Run Prompt"
            className="flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 shrink-0"
          >
            <Play size={13} className={isGenerating ? 'animate-pulse text-indigo-500' : 'text-indigo-500'} />
            <span>{isGenerating ? 'Streaming...' : 'Test Run'}</span>
          </button>
        </div>
      </div>

      {/* PRO MODE: Tab Navigation */}
      {mode === 'pro' && (
        <div className="flex items-center justify-between px-3 border-b border-slate-200 dark:border-slate-800 bg-slate-100/50 dark:bg-slate-900/30 text-xs">
          <div className="flex gap-1">
            <button
              onClick={() => setEditorTab('system')}
              className={`py-2 px-3 border-b-2 font-medium transition-all ${
                editorTab === 'system'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-slate-950'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              System Prompt
            </button>
            <button
              onClick={() => setEditorTab('user')}
              className={`py-2 px-3 border-b-2 font-medium transition-all ${
                editorTab === 'user'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-slate-950'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              User Request / Context
            </button>
            <button
              onClick={() => setEditorTab('fewshot')}
              className={`py-2 px-3 border-b-2 font-medium transition-all ${
                editorTab === 'fewshot'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-slate-950'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Few-Shot ({(promptState.fewShotExamples || []).length})
            </button>
            <button
              onClick={() => setEditorTab('chain')}
              className={`py-2 px-3 border-b-2 font-medium transition-all ${
                editorTab === 'chain'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-slate-950'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Chaining ({(promptState.chainSteps || []).length})
            </button>
            <button
              onClick={() => setEditorTab('preview')}
              className={`py-2 px-3 border-b-2 font-medium transition-all flex items-center gap-1 ${
                editorTab === 'preview'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-white dark:bg-slate-950'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Eye size={12} />
              <span>Compiled Preview</span>
            </button>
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

      {/* Editor Content Body */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        className="flex-1 flex flex-col min-h-0 overflow-y-auto p-3 space-y-3"
      >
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
                <textarea
                  value={promptState.systemPrompt || ''}
                  onChange={(e) => onChange({ ...promptState, systemPrompt: e.target.value })}
                  placeholder={`<instructions>\nYou are an elite software architect and security auditor.\nAnalyze code for vulnerabilities, edge case errors, and async performance.\nDo not assume missing context; verify from first principles.\n</instructions>`}
                  className="w-full flex-1 min-h-[220px] font-mono text-xs p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-indigo-500 resize-none leading-relaxed"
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
                <textarea
                  value={promptState.userPrompt || ''}
                  onChange={(e) => onChange({ ...promptState, userPrompt: e.target.value })}
                  placeholder={`<context>\nUser Query: {{user_query}}\nTarget Language: {{language}}\n</context>\n\n<task>\nRefactor and optimize the above code snippet with line-by-line justification.\n</task>`}
                  className="w-full flex-1 min-h-[220px] font-mono text-xs p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-indigo-500 resize-none leading-relaxed"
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
                            <textarea
                              value={ex.input || ''}
                              onChange={(e) => updateFewShot(idx, 'input', e.target.value)}
                              rows={3}
                              className="w-full text-xs p-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-hidden"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-500 uppercase font-sans">Expected Output</label>
                            <textarea
                              value={ex.output || ''}
                              onChange={(e) => updateFewShot(idx, 'output', e.target.value)}
                              rows={3}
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
                        <textarea
                          value={step.prompt || ''}
                          onChange={(e) => updateChainStep(idx, 'prompt', e.target.value)}
                          rows={3}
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
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <div className="flex items-center gap-3">
                    <span>Ready-to-paste compiled prompt (variables substituted)</span>
                    <span className="font-mono text-slate-600 dark:text-slate-400">
                      {compiledPrompt.length} chars · ~{compiledTokens} tokens
                    </span>
                  </div>
                  <button
                    onClick={handleCopyPrompt}
                    disabled={!compiledPrompt}
                    className="flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-medium hover:bg-indigo-100 disabled:opacity-40"
                  >
                    {copiedPrompt ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedPrompt ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="w-full flex-1 min-h-[220px] font-mono text-xs p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 overflow-y-auto whitespace-pre-wrap leading-relaxed select-text">
                  {compiledPrompt || 'Start typing your prompt to see the compiled preview...'}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* GUIDED MODE: Field by Field form */}
        {mode === 'guided' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-1 text-xs">
                <button
                  onClick={() => setShowGuidedPreview(false)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    !showGuidedPreview
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Guided Builder
                </button>
                <button
                  onClick={() => setShowGuidedPreview(true)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
                    showGuidedPreview
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Eye size={12} />
                  <span>Compiled Preview</span>
                </button>
              </div>
              {showGuidedPreview && (
                <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
                  <span>{compiledPrompt.length} chars · ~{compiledTokens} tokens</span>
                  <button
                    onClick={handleCopyPrompt}
                    disabled={!compiledPrompt}
                    className="flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-sans font-medium hover:bg-indigo-100 disabled:opacity-40"
                  >
                    {copiedPrompt ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedPrompt ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
              )}
            </div>

            {showGuidedPreview ? (
              <pre className="w-full min-h-[260px] font-mono text-xs p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 overflow-y-auto whitespace-pre-wrap leading-relaxed select-text">
                {compiledPrompt || 'Fill in the guided fields to see the compiled preview...'}
              </pre>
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
              <textarea
                value={promptState.goal || ''}
                onChange={(e) => onChange({ ...promptState, goal: e.target.value })}
                rows={3}
                placeholder="What must the AI accomplish? Use {{variables}} for user inputs."
                className="w-full text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Context & Background
              </label>
              <textarea
                value={promptState.context || ''}
                onChange={(e) => onChange({ ...promptState, context: e.target.value })}
                rows={2}
                placeholder="Technical environment, data schema, or business constraints..."
                className="w-full text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Constraints & Negative Instructions
              </label>
              <textarea
                value={promptState.constraints || ''}
                onChange={(e) => onChange({ ...promptState, constraints: e.target.value })}
                rows={2}
                placeholder="e.g. Do not use external libraries. Output only standard markdown."
                className="w-full text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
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

            {showVariableDrawer && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {detectedVars.map((v) => (
                  <div key={v} className="space-y-0.5">
                    <label className="text-[10px] font-mono text-indigo-800 dark:text-indigo-300 font-medium">
                      {"{{" + v + "}}"}
                    </label>
                    <input
                      type="text"
                      value={variableValues[v] || ''}
                      onChange={(e) => onVariableChange(v, e.target.value)}
                      placeholder={`Value for ${v}...`}
                      className="w-full text-xs px-2.5 py-1.5 rounded border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
