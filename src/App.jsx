import React, { useState, useEffect, useCallback } from 'react';
import {
  Menu,
  Moon,
  Sun,
  Settings,
  Sparkles,
  Command,
  BookOpen,
  Code,
  Terminal,
} from 'lucide-react';
import Sidebar from './components/Sidebar';
import PromptEditor from './components/PromptEditor';
import OutputPane from './components/OutputPane';
import SettingsDrawer from './components/SettingsDrawer';
import CommandPalette from './components/CommandPalette';
import ExportCodeModal from './components/ExportCodeModal';
import CritiqueModal from './components/CritiqueModal';
import { usePromptStream } from './hooks/usePromptStream';
import { usePromptHistory } from './hooks/usePromptHistory';
import {
  readTheme,
  loadSavedPrompts,
  savePromptsToStorage,
  sanitizePrompt,
  assemblePrompt,
  buildEnhanceQuery,
  parseEnhancement,
  packPromptStateToUrl,
  unpackPromptStateFromUrl,
  mapTemplateModel,
} from './lib/promptUtils';
import { callGemini, userMessage, getAccessCode, setAccessCode } from './lib/geminiClient';
import { loadAllTemplates } from './lib/templateLoader';

const DEFAULT_PROMPT_STATE = {
  id: 'current-draft',
  title: 'Production API Code Auditor',
  category: 'Code',
  targetModel: 'gemini-3.8-flash',
  systemPrompt: `<instructions>
You are a Principal Software Architect and Security Auditor.
Your goal is to inspect code for memory safety, concurrency bugs, algorithmic complexity, and idiomatic maintainability.
- Do not assume unstated parameters.
- Provide crisp, actionable recommendations with line-by-line diffs.
- Output in clear Markdown structure.
</instructions>`,
  userPrompt: `<context>
Analyze the following {{endpoint_name}} handler in {{programming_language}}:
\`\`\`
{{code_snippet}}
\`\`\`
</context>

<task>
Identify potential security holes, concurrency bottlenecks, and propose an optimized implementation.
</task>`,
  role: 'Principal Software Architect and Security Auditor',
  goal: 'Inspect code for concurrency bugs, edge-case crashes, and security vulnerabilities.',
  context: 'Production high-throughput backend service.',
  constraints: 'Do not assume unstated parameters. Provide crisp code diffs. Use standard markdown.',
  tone: 'Technical, rigorous, and concise',
  fewShotExamples: [],
  chainSteps: [],
  jsonSchema: null,
  attachments: [],
};

export default function App() {
  // Theme State
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('promptcraft_theme', theme);
    } catch {
      // storage blocked
    }
  }, [theme]);

  // Mode: 'pro' (IDE tabs) | 'guided' (Field-by-field)
  const [mode, setMode] = useState('pro');

  // Mobile viewport tab: 'templates' | 'editor' | 'output'
  const [mobileTab, setMobileTab] = useState('editor');

  // UI Drawer & Modal States
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [isAbMode, setIsAbMode] = useState(false);
  const [critiqueModalOpen, setCritiqueModalOpen] = useState(false);
  const [critiqueLoading, setCritiqueLoading] = useState(false);
  const [critiqueData, setCritiqueData] = useState(null);

  // Model & BYOK Parameters
  const [modelParams, setModelParams] = useState({
    model: 'gemini-3.8-flash',
    temperature: 0.7,
    topP: 0.95,
    maxTokens: 2048,
  });

  const [byokKeys, setByokKeys] = useState(() => {
    try {
      const stored = localStorage.getItem('promptcraft_byok');
      return stored ? JSON.parse(stored) : {};
    } catch {
      return {};
    }
  });

  const handleByokChange = (nextKeys) => {
    setByokKeys(nextKeys);
    try {
      localStorage.setItem('promptcraft_byok', JSON.stringify(nextKeys));
    } catch {
      // storage blocked
    }
  };

  const [accessCode, setAccessCodeState] = useState(getAccessCode);
  const handleAccessCodeChange = (code) => {
    setAccessCodeState(code);
    setAccessCode(code);
  };

  // Active Prompt State & Variable Values (initialized with hash if present)
  const [promptState, setPromptState] = useState(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const unpacked = unpackPromptStateFromUrl(window.location.hash);
      if (unpacked) return { ...DEFAULT_PROMPT_STATE, ...unpacked };
    }
    return DEFAULT_PROMPT_STATE;
  });

  const [variableValues, setVariableValues] = useState(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const unpacked = unpackPromptStateFromUrl(window.location.hash);
      if (unpacked?.values) return unpacked.values;
    }
    return {
      endpoint_name: '/api/v1/checkout',
      programming_language: 'TypeScript / Node.js',
      code_snippet: 'async function processOrder(req, res) {\n  const user = await db.getUser(req.body.userId);\n  await payment.charge(user.card, req.body.amount);\n  res.json({ success: true });\n}',
    };
  });

  // Prompt History & Snapshots
  const { history, saveSnapshot, restoreSnapshot, clearHistory } = usePromptHistory(
    promptState,
    (restored) => setPromptState(restored)
  );

  // Saved Prompts Library
  const [savedPrompts, setSavedPrompts] = useState(() => loadSavedPrompts([]));

  // Streaming Hook for Variant A (Primary)
  const streamA = usePromptStream();

  // Streaming Hook for Variant B (A/B Arena)
  const streamB = usePromptStream();

  // All templates cache for Command Palette
  const [allTemplatesList, setAllTemplatesList] = useState([]);
  useEffect(() => {
    loadAllTemplates().then((t) => setAllTemplatesList(t)).catch(() => {});
  }, []);

  // Handle Variable Updates
  const handleVariableChange = (varName, val) => {
    setVariableValues((prev) => ({ ...prev, [varName]: val }));
  };

  // Run Prompt Execution
  const handleRunPrompt = useCallback(async () => {
    setMobileTab('output');
    const assembledA = assemblePrompt(promptState, variableValues);

    // Save snapshot on run
    saveSnapshot(`Run: ${promptState.title || 'Draft'}`);

    const runEngine = async ({ signal, onChunk }) => {
      const res = await callGemini({
        mode: 'run',
        userQuery: assembledA,
        model: modelParams.model,
        signal,
        onChunk,
      });
      // If non-streaming returned text in one shot, emit chunk
      if (typeof res === 'string' && !streamA.output) {
        onChunk(res);
      }
    };

    try {
      await streamA.startStream({
        runFn: runEngine,
        promptText: assembledA,
        model: modelParams.model,
      });

      // If in A/B Arena mode, also trigger Variant B
      if (isAbMode) {
        const assembledB = assemblePrompt(
          { ...promptState, targetModel: 'gpt-4o' },
          variableValues
        );
        streamB.startStream({
          runFn: async ({ signal, onChunk }) => {
            const resB = await callGemini({
              mode: 'run',
              userQuery: assembledB,
              model: 'gpt-4o',
              signal,
              onChunk,
            });
            if (typeof resB === 'string') onChunk(resB);
          },
          promptText: assembledB,
          model: 'gpt-4o',
        });
      }
    } catch (err) {
      console.warn('Execution error:', err);
    }
  }, [promptState, variableValues, modelParams.model, isAbMode, saveSnapshot, streamA, streamB]);

  // Save Prompt to Library
  const handleSaveToLibrary = useCallback(() => {
    const newEntry = sanitizePrompt({
      ...promptState,
      id: `saved-${Date.now()}`,
      createdAt: new Date().toISOString(),
    });
    const updated = [newEntry, ...savedPrompts.filter((p) => p.id !== newEntry.id)];
    setSavedPrompts(updated);
    savePromptsToStorage(updated);
    saveSnapshot(`Saved to Library: ${newEntry.title}`);
  }, [promptState, savedPrompts, saveSnapshot]);

  // Delete Prompt from Library
  const handleDeleteSavedPrompt = (id) => {
    const updated = savedPrompts.filter((p) => p.id !== id);
    setSavedPrompts(updated);
    savePromptsToStorage(updated);
  };

  // Toggle Favorite
  const handleToggleFavorite = (id) => {
    const updated = savedPrompts.map((p) => (p.id === id ? { ...p, isFavorite: !p.isFavorite } : p));
    setSavedPrompts(updated);
    savePromptsToStorage(updated);
  };

  // Load Template
  const handleSelectTemplate = (tpl) => {
    // Map template tag (e.g. "ChatGPT", "Claude", "Gemini", "Midjourney") to actual runnable model
    const mappedModel = mapTemplateModel(tpl.targetModel, modelParams.model, byokKeys);
    if (mappedModel !== modelParams.model && tpl.targetModel !== 'Midjourney') {
      setModelParams((prev) => ({ ...prev, model: mappedModel }));
    }

    const newState = {
      ...promptState,
      title: tpl.title,
      category: tpl.category || 'Productivity',
      targetModel: tpl.targetModel || modelParams.model,
      role: tpl.role || '',
      goal: tpl.goal || '',
      context: tpl.context || '',
      constraints: tpl.constraints || '',
      tone: tpl.tone || '',
      systemPrompt: tpl.role ? `<instructions>\nAct as ${tpl.role}.\n</instructions>` : promptState.systemPrompt,
      userPrompt: tpl.goal ? `<task>\n${tpl.goal}\n</task>\n\n<context>\n${tpl.context || ''}\n</context>` : promptState.userPrompt,
    };
    setPromptState(newState);
    setMobileTab('editor');
    saveSnapshot(`Loaded: ${tpl.title}`);
  };

  // AI Prompt Diagnostic & Optimizer ("Critique & Upgrade")
  const handleCritiquePrompt = async () => {
    setCritiqueModalOpen(true);
    setCritiqueLoading(true);
    const query = buildEnhanceQuery(promptState);

    try {
      const raw = await callGemini({
        mode: 'enhance',
        userQuery: query,
        model: modelParams.model,
      });
      const enhanced = parseEnhancement(raw, promptState);

      const upgradedState = {
        ...promptState,
        role: enhanced.role,
        goal: enhanced.goal,
        context: enhanced.context,
        constraints: enhanced.constraints,
        tone: enhanced.tone,
        systemPrompt: `<instructions>\nAct as ${enhanced.role}.\nAdopt a ${enhanced.tone} tone.\n</instructions>`,
        userPrompt: `<task>\n${enhanced.goal}\n</task>\n\n<context>\n${enhanced.context}\n</context>\n\n<constraints>\n${enhanced.constraints}\n</constraints>`,
      };

      // Scorecard computation
      const scores = {
        clarity: Math.min(10, Math.max(6, Math.round((enhanced.goal.length > 50 ? 9 : 7)))),
        constraints: Math.min(10, Math.max(5, Math.round((enhanced.constraints.length > 40 ? 9 : 6)))),
        fewShot: (promptState.fewShotExamples || []).length > 0 ? 9 : 6,
        outputStructure: enhanced.constraints.includes('JSON') || enhanced.constraints.includes('markdown') ? 9 : 7,
      };

      setCritiqueData({
        scores,
        explanation: enhanced.explanation,
        upgradedState,
      });
    } catch (err) {
      setCritiqueData({
        scores: { clarity: 6, constraints: 5, fewShot: 5, outputStructure: 6 },
        explanation: `Diagnostic analysis encountered an issue: ${userMessage(err)}. Please try again or inspect your prompt fields.`,
        upgradedState: null,
      });
    } finally {
      setCritiqueLoading(false);
    }
  };

  // Share Link generator
  const handleShareLink = () => {
    const hash = packPromptStateToUrl(promptState, variableValues);
    const fullUrl = `${window.location.origin}${window.location.pathname}${hash}`;
    navigator.clipboard.writeText(fullUrl).then(() => {
      window.location.hash = hash;
      alert('Shareable prompt link copied to clipboard!');
    }).catch(() => {
      prompt('Copy this link:', fullUrl);
    });
  };

  // Global Keyboard Shortcuts (Cmd/Ctrl + Enter, Cmd/Ctrl + S, Cmd/Ctrl + B)
  useEffect(() => {
    const handleKeyDown = (e) => {
      const isCmdOrCtrl = e.metaKey || e.ctrlKey;
      if (isCmdOrCtrl && e.key === 'Enter') {
        e.preventDefault();
        handleRunPrompt();
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveToLibrary();
      } else if (isCmdOrCtrl && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleRunPrompt, handleSaveToLibrary]);

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 antialiased font-sans">
      {/* Top Application Header */}
      <header className="flex items-center justify-between px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md z-40 shrink-0">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setSidebarOpen((prev) => !prev)}
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Toggle Sidebar (Cmd/Ctrl + B)"
          >
            <Menu size={16} />
          </button>

          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-600 text-white shadow-xs">
              <Sparkles size={16} />
            </div>
            <div>
              <h1 className="text-xs font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>PromptCraft Studio</span>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-semibold">
                  IDE v2.0
                </span>
              </h1>
            </div>
          </div>
        </div>

        {/* Global Quick Command & Settings */}
        <div className="flex items-center gap-2">
          {/* Quick Palette Button */}
          <button
            onClick={() => setPaletteOpen(true)}
            className="flex items-center gap-2 text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <Command size={13} />
            <span className="hidden sm:inline">Commands</span>
            <kbd className="hidden sm:inline text-[10px] font-mono px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-700">
              ⌘K
            </kbd>
          </button>

          {/* Theme Toggle */}
          <button
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} theme`}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          {/* Settings Drawer Button */}
          <button
            onClick={() => setSettingsOpen(true)}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Settings & BYOK Keys"
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      {/* Main 3-Pane Workspace (Desktop layout + Mobile tab switching) */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* PANE 1: LEFT SIDEBAR (Templates, Library, History) */}
        <div className={`${mobileTab === 'templates' ? 'flex flex-1' : 'hidden'} md:flex h-full`}>
          <Sidebar
            isOpen={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
            savedPrompts={savedPrompts}
            onSelectSavedPrompt={(p) => {
              setPromptState(p);
              setMobileTab('editor');
              saveSnapshot(`Opened: ${p.title}`);
            }}
            onDeleteSavedPrompt={handleDeleteSavedPrompt}
            onToggleFavorite={handleToggleFavorite}
            onSelectTemplate={handleSelectTemplate}
            history={history}
            onRestoreSnapshot={restoreSnapshot}
            onClearHistory={clearHistory}
          />
        </div>

        {/* PANE 2: CENTER PROMPT EDITOR */}
        <div className={`${mobileTab === 'editor' ? 'flex flex-1' : 'hidden'} md:flex flex-1 min-w-0 h-full`}>
          <PromptEditor
            promptState={promptState}
            onChange={setPromptState}
            onRun={handleRunPrompt}
            onSave={handleSaveToLibrary}
            onCritique={handleCritiquePrompt}
            onShare={handleShareLink}
            isGenerating={streamA.isStreaming || streamB.isStreaming}
            mode={mode}
            onModeToggle={() => setMode((m) => (m === 'pro' ? 'guided' : 'pro'))}
            variableValues={variableValues}
            onVariableChange={handleVariableChange}
          />
        </div>

        {/* PANE 3: RIGHT OUTPUT & TELEMETRY PANE */}
        <div className={`${mobileTab === 'output' ? 'flex flex-1' : 'hidden'} md:flex flex-1 min-w-0 h-full`}>
          <OutputPane
            output={streamA.output}
            isStreaming={streamA.isStreaming}
            error={streamA.error}
            telemetry={streamA.telemetry}
            onStop={() => {
              streamA.stopStream();
              streamB.stopStream();
            }}
            onOpenExportModal={() => setExportModalOpen(true)}
            isAbMode={isAbMode}
            onToggleAbMode={() => setIsAbMode((prev) => !prev)}
            variantBOutput={streamB.output}
            variantBTelemetry={streamB.telemetry}
            isVariantBStreaming={streamB.isStreaming}
            modelA={modelParams.model}
            modelB="gpt-4o"
            targetModel={promptState.targetModel}
            promptText={assemblePrompt(promptState, variableValues)}
            onSendToContext={(responseText) => {
              const previousBlock = `\n\n<previous_output>\n${responseText}\n</previous_output>`;
              setPromptState((prev) => ({
                ...prev,
                userPrompt: (prev.userPrompt || '') + previousBlock,
                context: prev.context ? prev.context + previousBlock : prev.context,
              }));
              saveSnapshot('Appended output to context');
            }}
          />
        </div>
      </div>

      {/* Mobile Bottom Tab Bar (< 768px) */}
      <div className="flex md:hidden items-center justify-around border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 py-2 px-3 z-40 shrink-0">
        <button
          onClick={() => setMobileTab('templates')}
          className={`flex flex-col items-center gap-1 text-[11px] font-medium transition-colors ${
            mobileTab === 'templates'
              ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <BookOpen size={16} />
          <span>Packs</span>
        </button>
        <button
          onClick={() => setMobileTab('editor')}
          className={`flex flex-col items-center gap-1 text-[11px] font-medium transition-colors ${
            mobileTab === 'editor'
              ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Code size={16} />
          <span>Editor</span>
        </button>
        <button
          onClick={() => setMobileTab('output')}
          className={`flex flex-col items-center gap-1 text-[11px] font-medium relative transition-colors ${
            mobileTab === 'output'
              ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Terminal size={16} />
          {streamA.isStreaming && (
            <span className="absolute top-0 right-3 w-2 h-2 rounded-full bg-indigo-500 animate-ping" />
          )}
          <span>Output</span>
        </button>
      </div>

      {/* MODALS & DRAWERS */}
      <SettingsDrawer
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        modelParams={modelParams}
        onChangeModelParams={setModelParams}
        byokKeys={byokKeys}
        onChangeByokKeys={handleByokChange}
        accessCode={accessCode}
        onChangeAccessCode={handleAccessCodeChange}
        jsonSchema={promptState.jsonSchema}
        onChangeJsonSchema={(schema) => setPromptState((prev) => ({ ...prev, jsonSchema: schema }))}
      />

      <CommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onRun={handleRunPrompt}
        onSave={handleSaveToLibrary}
        onCritique={handleCritiquePrompt}
        onToggleAb={() => setIsAbMode((prev) => !prev)}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onToggleMode={() => setMode((m) => (m === 'pro' ? 'guided' : 'pro'))}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenExport={() => setExportModalOpen(true)}
        theme={theme}
        mode={mode}
        templates={allTemplatesList}
        onSelectTemplate={handleSelectTemplate}
      />

      <ExportCodeModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        promptState={promptState}
        variableValues={variableValues}
        modelParams={modelParams}
      />

      <CritiqueModal
        isOpen={critiqueModalOpen}
        onClose={() => setCritiqueModalOpen(false)}
        critiqueData={critiqueData}
        isLoading={critiqueLoading}
        onApplyUpgrade={(upgraded) => {
          setPromptState(upgraded);
          saveSnapshot('Applied AI Upgrade');
        }}
      />
    </div>
  );
}
