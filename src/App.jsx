import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MotionConfig, motion, AnimatePresence } from 'motion/react';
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
  RotateCcw,
  X,
  PanelRightOpen,
  PanelRightClose,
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

const PANE_WIDTHS_KEY = 'promptcraft_pane_widths';
const DEFAULT_SIDEBAR_WIDTH = 300;
const DEFAULT_OUTPUT_WIDTH = 380;
const MIN_SIDEBAR = 200;
const MAX_SIDEBAR = 520;
const MIN_CONSOLE = 240;
const MIN_CENTER = 420;
const RESIZER_TOTAL = 16;

function clampWidths(widths, { viewportWidth, sidebarOpen, outputOpen }) {
  const vw = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1280;
  let sidebar = Number.isFinite(widths.sidebar) ? widths.sidebar : DEFAULT_SIDEBAR_WIDTH;
  let output = Number.isFinite(widths.output) ? widths.output : DEFAULT_OUTPUT_WIDTH;

  const activeOutput = outputOpen ? output : 0;
  const maxSidebar = Math.max(
    MIN_SIDEBAR,
    Math.min(MAX_SIDEBAR, vw - activeOutput - MIN_CENTER - RESIZER_TOTAL)
  );
  sidebar = Math.min(maxSidebar, Math.max(MIN_SIDEBAR, Math.round(sidebar)));

  const activeSidebar = sidebarOpen ? sidebar : 0;
  const maxOutput = Math.max(
    MIN_CONSOLE,
    Math.min(Math.floor(vw * 0.6), vw - activeSidebar - MIN_CENTER - RESIZER_TOTAL)
  );
  output = Math.min(maxOutput, Math.max(MIN_CONSOLE, Math.round(output)));

  return { sidebar, output };
}

function readPaneWidths() {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  try {
    const raw = JSON.parse(localStorage.getItem(PANE_WIDTHS_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return clampWidths(
        { sidebar: Number(raw.sidebar), output: Number(raw.output) },
        { viewportWidth: vw, sidebarOpen: true, outputOpen: true }
      );
    }
  } catch {
    // storage blocked
  }
  return clampWidths(
    { sidebar: DEFAULT_SIDEBAR_WIDTH, output: DEFAULT_OUTPUT_WIDTH },
    { viewportWidth: vw, sidebarOpen: true, outputOpen: true }
  );
}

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
  const [outputOpen, setOutputOpen] = useState(true);
  const [maximizedPane, setMaximizedPane] = useState(null); // null | 'editor' | 'output'
  const [paneWidths, setPaneWidths] = useState(readPaneWidths);
  const [activeResizer, setActiveResizer] = useState(null); // null | 'sidebar' | 'output'
  const [abDragging, setAbDragging] = useState(false);
  const workspaceRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(PANE_WIDTHS_KEY, JSON.stringify(paneWidths));
    } catch {
      // storage blocked
    }
  }, [paneWidths]);

  // Re-clamp side panes immediately on window resize so center pane is never crushed
  useEffect(() => {
    const handleWindowResize = () => {
      if (window.innerWidth < 768) return;
      setPaneWidths((prev) => {
        const next = clampWidths(prev, {
          viewportWidth: window.innerWidth,
          sidebarOpen,
          outputOpen,
        });
        if (next.sidebar === prev.sidebar && next.output === prev.output) return prev;
        return next;
      });
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, [sidebarOpen, outputOpen]);

  const startResizing = useCallback((which) => (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setActiveResizer(which);

    const handleMove = (moveEvent) => {
      const container = workspaceRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const viewportWidth = rect.width;

      if (which === 'sidebar') {
        const rawSidebar = moveEvent.clientX - rect.left;
        setPaneWidths((prev) => {
          const consoleWidth = outputOpen ? prev.output : 0;
          const maxAllowed = Math.max(
            MIN_SIDEBAR,
            Math.min(MAX_SIDEBAR, viewportWidth - consoleWidth - MIN_CENTER - RESIZER_TOTAL)
          );
          const clamped = Math.min(maxAllowed, Math.max(MIN_SIDEBAR, Math.round(rawSidebar)));
          return { ...prev, sidebar: clamped };
        });
      } else if (which === 'output') {
        const rawOutput = rect.right - moveEvent.clientX;
        setPaneWidths((prev) => {
          const sidebarWidth = sidebarOpen ? prev.sidebar : 0;
          const maxAllowed = Math.max(
            MIN_CONSOLE,
            Math.min(Math.floor(viewportWidth * 0.6), viewportWidth - sidebarWidth - MIN_CENTER - RESIZER_TOTAL)
          );
          const clamped = Math.min(maxAllowed, Math.max(MIN_CONSOLE, Math.round(rawOutput)));
          return { ...prev, output: clamped };
        });
      }
    };

    const handleUp = () => {
      setActiveResizer(null);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  }, [outputOpen, sidebarOpen]);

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

  // Undo toast for Clear / Delete Saved actions (6-second auto-dismiss)
  const [undoToast, setUndoToast] = useState(null);
  const undoTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  const createBlankPromptState = useCallback(
    () => ({
      id: 'current-draft',
      title: '',
      category: 'Productivity',
      targetModel: modelParams.model || 'gemini-3.8-flash',
      systemPrompt: '',
      userPrompt: '',
      role: '',
      goal: '',
      context: '',
      constraints: '',
      tone: '',
      fewShotExamples: [],
      chainSteps: [],
      jsonSchema: null,
      attachments: [],
    }),
    [modelParams.model]
  );

  const dismissUndoToast = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoToast(null);
  }, []);

  const showUndoToast = useCallback((toastPayload) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoToast({ ...toastPayload, id: Date.now() });
    undoTimerRef.current = setTimeout(() => {
      setUndoToast(null);
      undoTimerRef.current = null;
    }, 6000);
  }, []);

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
    setPromptState((prev) => ({ ...prev, id: newEntry.id }));
    saveSnapshot(`Saved to Library: ${newEntry.title}`);
  }, [promptState, savedPrompts, saveSnapshot]);

  // Delete Prompt from Library
  const handleDeleteSavedPrompt = (id) => {
    const updated = savedPrompts.filter((p) => p.id !== id);
    setSavedPrompts(updated);
    savePromptsToStorage(updated);
  };

  // Clear all active prompt fields with 6-second Undo safeguard
  const handleClearPrompt = useCallback(() => {
    const previousPromptState = promptState;
    const previousVariableValues = variableValues;
    setPromptState(createBlankPromptState());
    setVariableValues({});
    showUndoToast({
      message: 'Prompt cleared',
      previousPromptState,
      previousVariableValues,
      deletedSavedPrompt: null,
    });
  }, [promptState, variableValues, createBlankPromptState, showUndoToast]);

  // Active saved prompt check (true only if loaded from user Library, never built-in templates)
  const isActiveSavedPrompt = savedPrompts.some((p) => p.id === promptState.id);

  // Delete the currently loaded saved Library prompt and clear editor
  const handleDeleteActiveSavedPrompt = useCallback(() => {
    const target = savedPrompts.find((p) => p.id === promptState.id);
    if (!target) return;
    const previousPromptState = promptState;
    const previousVariableValues = variableValues;

    const updated = savedPrompts.filter((p) => p.id !== target.id);
    setSavedPrompts(updated);
    savePromptsToStorage(updated);

    setPromptState(createBlankPromptState());
    setVariableValues({});
    showUndoToast({
      message: `Deleted "${target.title || 'Untitled Prompt'}"`,
      previousPromptState,
      previousVariableValues,
      deletedSavedPrompt: target,
    });
  }, [savedPrompts, promptState, variableValues, createBlankPromptState, showUndoToast]);

  // Undo last Clear / Delete Saved action
  const handleUndoClear = useCallback(() => {
    if (!undoToast) return;
    setPromptState(undoToast.previousPromptState);
    setVariableValues(undoToast.previousVariableValues);
    if (undoToast.deletedSavedPrompt) {
      setSavedPrompts((prev) => {
        if (prev.some((p) => p.id === undoToast.deletedSavedPrompt.id)) return prev;
        const restored = [undoToast.deletedSavedPrompt, ...prev];
        savePromptsToStorage(restored);
        return restored;
      });
    }
    dismissUndoToast();
  }, [undoToast, dismissUndoToast]);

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
      id: 'current-draft',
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

  const isAnyResizing = Boolean(activeResizer) || abDragging;
  const showSidebarDesktop = sidebarOpen && maximizedPane === null;
  const showEditorDesktop = maximizedPane !== 'output';
  const showOutputDesktop = outputOpen && maximizedPane !== 'editor';

  const handleLoadStarter = useCallback(() => {
    setPromptState(DEFAULT_PROMPT_STATE);
    setVariableValues({
      endpoint_name: '/api/v1/checkout',
      programming_language: 'TypeScript / Node.js',
      code_snippet: 'async function processOrder(req, res) {\n  const user = await db.getUser(req.body.userId);\n  await payment.charge(user.card, req.body.amount);\n  res.json({ success: true });\n}',
    });
    setMobileTab('editor');
    saveSnapshot('Loaded starter template');
  }, [saveSnapshot]);

  const handleCopyPromptOffline = useCallback(async () => {
    const compiled = assemblePrompt(promptState, variableValues);
    if (!compiled) return;
    try {
      await navigator.clipboard.writeText(compiled);
      showUndoToast({
        message: 'Prompt copied to clipboard',
        previousPromptState: null,
        previousVariableValues: null,
        deletedSavedPrompt: null,
      });
    } catch (err) {
      console.warn('Copy failed:', err);
    }
  }, [promptState, variableValues, showUndoToast]);

  return (
    <MotionConfig reducedMotion="user">
    <div
      className={`flex flex-col h-screen w-screen overflow-hidden studio-canvas text-slate-900 dark:text-zinc-100 antialiased font-sans ${
        isAnyResizing ? 'is-resizing' : ''
      }`}
    >
      {/* Top Application Header */}
      <header className="studio-chrome flex items-center justify-between px-3 py-2 border-b z-40 shrink-0">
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
            <kbd className="hidden sm:inline-flex studio-kbd">
              ⌘K
            </kbd>
          </button>

          {/* Output Console Toggle */}
          <button
            type="button"
            onClick={() => {
              if (maximizedPane === 'editor') setMaximizedPane(null);
              setOutputOpen((prev) => !prev);
            }}
            className="hidden md:inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={outputOpen ? 'Collapse Execution Console' : 'Expand Execution Console'}
            aria-label={outputOpen ? 'Collapse Execution Console' : 'Expand Execution Console'}
          >
            {outputOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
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

      {/* Main 3-Pane Workspace (Desktop resizable split layout + Mobile tab switching) */}
      <div ref={workspaceRef} className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* PANE 1: LEFT SIDEBAR (Templates, Library, History) */}
        <div
          className={`ide-pane pane-enter-1 ${
            mobileTab === 'templates' ? 'flex flex-1' : 'hidden'
          } ${showSidebarDesktop ? 'md:flex md:flex-none' : 'md:hidden'} h-full min-w-0 shrink-0 overflow-hidden box-border`}
          style={showSidebarDesktop ? { width: `${paneWidths.sidebar}px`, maxWidth: `${MAX_SIDEBAR}px` } : undefined}
        >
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

        {/* Split Handle: Sidebar ↔ Editor */}
        {showSidebarDesktop && showEditorDesktop && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Studio Explorer and Prompt Editor"
            title="Drag to resize • Double-click to reset width"
            data-dragging={activeResizer === 'sidebar' ? 'true' : 'false'}
            onPointerDown={startResizing('sidebar')}
            onDoubleClick={() => setPaneWidths((prev) => ({ ...prev, sidebar: DEFAULT_SIDEBAR_WIDTH }))}
            className="split-handle hidden md:flex"
          />
        )}

        {/* PANE 2: CENTER PROMPT EDITOR */}
        <div
          className={`ide-pane pane-enter-2 ${
            mobileTab === 'editor' ? 'flex flex-1' : 'hidden'
          } ${showEditorDesktop ? 'md:flex md:flex-1 md:min-w-[420px]' : 'md:hidden'} min-w-0 h-full overflow-hidden box-border`}
        >
          <PromptEditor
            promptState={promptState}
            onChange={setPromptState}
            onRun={handleRunPrompt}
            onSave={handleSaveToLibrary}
            onClear={handleClearPrompt}
            isSavedPrompt={isActiveSavedPrompt}
            onDeleteSaved={handleDeleteActiveSavedPrompt}
            onCritique={handleCritiquePrompt}
            onShare={handleShareLink}
            isGenerating={streamA.isStreaming || streamB.isStreaming}
            mode={mode}
            onModeToggle={() => setMode((m) => (m === 'pro' ? 'guided' : 'pro'))}
            variableValues={variableValues}
            onVariableChange={handleVariableChange}
            isMaximized={maximizedPane === 'editor'}
            onToggleMaximize={() => setMaximizedPane((prev) => (prev === 'editor' ? null : 'editor'))}
            onOpenPalette={() => setPaletteOpen(true)}
            onLoadStarter={handleLoadStarter}
          />
        </div>

        {/* Split Handle: Editor ↔ Output */}
        {showEditorDesktop && showOutputDesktop && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Prompt Editor and Execution Console"
            title="Drag to resize • Double-click to reset width"
            data-dragging={activeResizer === 'output' ? 'true' : 'false'}
            onPointerDown={startResizing('output')}
            onDoubleClick={() => setPaneWidths((prev) => ({ ...prev, output: DEFAULT_OUTPUT_WIDTH }))}
            className="split-handle hidden md:flex"
          />
        )}

        {/* PANE 3: RIGHT OUTPUT & TELEMETRY PANE */}
        <div
          className={`ide-pane pane-enter-3 ${
            mobileTab === 'output' ? 'flex flex-1' : 'hidden'
          } ${
            showOutputDesktop
              ? maximizedPane === 'output'
                ? 'md:flex md:flex-1'
                : 'md:flex md:flex-none'
              : 'md:hidden'
          } min-w-0 h-full shrink-0 overflow-hidden box-border`}
          style={
            showOutputDesktop && maximizedPane !== 'output'
              ? { width: `${paneWidths.output}px`, maxWidth: '60vw' }
              : undefined
          }
        >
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
            isMaximized={maximizedPane === 'output'}
            onToggleMaximize={() => setMaximizedPane((prev) => (prev === 'output' ? null : 'output'))}
            onCollapse={() => {
              setOutputOpen(false);
              if (maximizedPane === 'output') setMaximizedPane(null);
            }}
            onDraggingChange={setAbDragging}
            onOpenPalette={() => setPaletteOpen(true)}
            onCopyPromptOffline={handleCopyPromptOffline}
            onLoadStarter={handleLoadStarter}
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

      {/* Animated Undo / Status Toast */}
      <AnimatePresence>
        {undoToast && (
          <motion.div
            key={undoToast.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
            className="prompt-toast studio-chrome bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-3.5 py-2 pb-2.5 rounded-full text-slate-900 dark:text-zinc-100 border border-[var(--border-strong)] shadow-xl text-xs"
          >
            <span className="whitespace-nowrap">{undoToast.message}</span>
            {undoToast.previousPromptState && (
              <button
                type="button"
                onClick={handleUndoClear}
                className="flex items-center gap-1 font-semibold text-[#6366f1] dark:text-[#a5b4fc] hover:opacity-80 transition-opacity shrink-0"
              >
                <RotateCcw size={13} />
                <span>Undo</span>
              </button>
            )}
            <button
              type="button"
              onClick={dismissUndoToast}
              title="Dismiss notification"
              aria-label="Dismiss notification"
              className="p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors shrink-0"
            >
              <X size={13} />
            </button>
            <div className="prompt-toast-progress" aria-hidden="true" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}
