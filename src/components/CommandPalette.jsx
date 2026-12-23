import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  Play,
  Save,
  Wand2,
  Columns,
  Moon,
  Sun,
  Settings,
  FileCode,
  Sliders,
  Sparkles,
} from 'lucide-react';

const PALETTE_SPRING = { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 };

export default function CommandPalette({
  isOpen,
  onClose,
  onRun,
  onSave,
  onCritique,
  onToggleAb,
  onToggleTheme,
  onToggleMode,
  onOpenSettings,
  onOpenExport,
  theme,
  mode,
  templates = [],
  onSelectTemplate,
}) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const handleQueryChange = (e) => {
    setQuery(e.target.value);
    setSelectedIndex(0);
  };

  // Global shortcut Cmd/Ctrl + K
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onClose(); // toggle
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const defaultActions = useMemo(() => [
    {
      id: 'run',
      title: 'Run Prompt',
      subtitle: 'Execute active prompt and stream tokens',
      icon: Play,
      shortcut: '⌘↵',
      run: () => { onRun(); onClose(); },
    },
    {
      id: 'critique',
      title: 'Critique & Upgrade Prompt',
      subtitle: 'AI diagnostic score & flaw optimizer',
      icon: Wand2,
      run: () => { onCritique(); onClose(); },
    },
    {
      id: 'save',
      title: 'Save Snapshot',
      subtitle: 'Save current state to library and history',
      icon: Save,
      shortcut: '⌘S',
      run: () => { onSave(); onClose(); },
    },
    {
      id: 'export',
      title: 'Export Production Code',
      subtitle: 'Copy ready-to-run TypeScript, Python, or cURL',
      icon: FileCode,
      run: () => { onOpenExport(); onClose(); },
    },
    {
      id: 'arena',
      title: 'Toggle A/B Arena',
      subtitle: 'Compare two prompt variants or models side-by-side',
      icon: Columns,
      run: () => { onToggleAb(); onClose(); },
    },
    {
      id: 'mode',
      title: mode === 'pro' ? 'Switch to Guided Mode' : 'Switch to Pro IDE Mode',
      subtitle: 'Toggle between structured fields and high-density IDE',
      icon: Sliders,
      run: () => { onToggleMode(); onClose(); },
    },
    {
      id: 'theme',
      title: theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme',
      subtitle: 'Toggle app color scheme',
      icon: theme === 'dark' ? Sun : Moon,
      run: () => { onToggleTheme(); onClose(); },
    },
    {
      id: 'settings',
      title: 'Open Settings & BYOK Keys',
      subtitle: 'Configure model params, API keys, and JSON schemas',
      icon: Settings,
      run: () => { onOpenSettings(); onClose(); },
    },
  ], [onRun, onCritique, onSave, onOpenExport, onToggleAb, onToggleMode, onToggleTheme, onOpenSettings, onClose, theme, mode]);

  // Combine actions and template search matches
  const filteredItems = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return defaultActions;

    const matchedActions = defaultActions.filter(
      (a) => a.title.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q)
    );

    const matchedTemplates = templates
      .filter((t) => t.title.toLowerCase().includes(q) || (t.tags && t.tags.some((tag) => tag.toLowerCase().includes(q))))
      .slice(0, 5)
      .map((t) => ({
        id: `tpl-${t.id}`,
        title: `Load Template: ${t.title}`,
        subtitle: `${t.category} • ${t.targetModel || 'All'}`,
        icon: Sparkles,
        run: () => { onSelectTemplate(t); onClose(); },
      }));

    return [...matchedActions, ...matchedTemplates];
  }, [query, defaultActions, templates, onSelectTemplate, onClose]);

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filteredItems.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredItems.length) % Math.max(1, filteredItems.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredItems[selectedIndex]) {
        filteredItems[selectedIndex].run();
      }
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="palette-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/50 backdrop-blur-md p-4"
        >
          <motion.div
            key="palette-modal"
            initial={{ opacity: 0, scale: 0.95, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -6 }}
            transition={PALETTE_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="studio-chrome w-full max-w-lg rounded-xl shadow-2xl border overflow-hidden flex flex-col"
          >
        {/* Search Input */}
        <div className="flex items-center px-3.5 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search size={16} className="text-slate-400 mr-2 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={handleQueryChange}
            onKeyDown={handleKeyDown}
            placeholder="Type a command or search templates..."
            className="w-full text-sm bg-transparent border-none text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden"
          />
          <kbd className="studio-kbd text-slate-500">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div className="max-h-80 overflow-y-auto p-1.5 space-y-0.5">
          {filteredItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No matching commands or templates.
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={item.id}
                  onClick={item.run}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`flex items-center justify-between p-2.5 rounded-lg cursor-pointer transition-colors text-xs ${
                    isSelected
                      ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-900 dark:text-indigo-200'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon size={14} className={isSelected ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'} />
                    <div className="truncate">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  {item.shortcut && (
                    <kbd className="studio-kbd text-slate-500 shrink-0">
                      {item.shortcut}
                    </kbd>
                  )}
                </div>
              );
            })
          )}
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
