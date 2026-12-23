import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  Bookmark,
  History,
  Star,
  Trash2,
  RefreshCw,
  Clock,
  BookOpen,
  PanelLeftClose,
} from 'lucide-react';
import {
  CATEGORIES,
  loadAllTemplates,
  searchTemplates,
} from '../lib/templateLoader';

const SIDEBAR_SPRING = { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 };

function updateSpotlightCoords(e) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
}

export default function Sidebar({
  savedPrompts = [],
  onSelectSavedPrompt,
  onDeleteSavedPrompt,
  onToggleFavorite,
  onSelectTemplate,
  history = [],
  onRestoreSnapshot,
  onClearHistory,
  isOpen,
  onClose,
}) {
  const [activeTab, setActiveTab] = useState('templates'); // 'templates' | 'saved' | 'history'
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [allTemplates, setAllTemplates] = useState([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);

  // Load all template packs asynchronously
  useEffect(() => {
    let mounted = true;
    loadAllTemplates()
      .then((data) => {
        if (mounted) setAllTemplates(data);
      })
      .catch((err) => console.error('Error loading templates:', err))
      .finally(() => {
        if (mounted) setLoadingTemplates(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Filter templates
  const filteredTemplates = useMemo(() => {
    return searchTemplates(allTemplates, searchQuery, selectedCategory, 'all');
  }, [allTemplates, searchQuery, selectedCategory]);

  // Filter saved prompts
  const filteredSaved = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return savedPrompts.filter((p) => {
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [savedPrompts, searchQuery]);

  return (
    <aside
      className={`studio-chrome flex flex-col border-r z-30 h-full w-full ${
        isOpen ? '' : 'hidden'
      }`}
    >
      {/* Header & Tabs */}
      <div className="p-3 border-b border-[var(--border-subtle)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400 truncate">
            Studio Explorer
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="tabular-nums text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-zinc-800/80 text-slate-600 dark:text-zinc-300 border border-[var(--border-subtle)]">
              {activeTab === 'templates'
                ? `${filteredTemplates.length} templates`
                : activeTab === 'saved'
                ? `${savedPrompts.length} saved`
                : `${history.length} snapshots`}
            </span>
            {onClose && (
              <motion.button
                whileTap={{ scale: 0.94 }}
                type="button"
                onClick={onClose}
                className="hidden md:inline-flex p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-zinc-800 transition-colors"
                title="Collapse Studio Explorer"
                aria-label="Collapse Studio Explorer"
              >
                <PanelLeftClose size={14} />
              </motion.button>
            )}
          </div>
        </div>

        {/* Tab Buttons with gliding layoutId active pill */}
        <div className="grid grid-cols-3 gap-1 bg-slate-200/70 dark:bg-zinc-900/90 p-0.5 rounded-lg text-xs font-medium border border-[var(--border-subtle)]">
          {[
            { id: 'templates', label: 'Packs', icon: BookOpen },
            { id: 'saved', label: 'Library', icon: Bookmark },
            { id: 'history', label: 'History', icon: History },
          ].map((tab) => {
            const TabIcon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md transition-colors ${
                  isActive
                    ? 'text-indigo-600 dark:text-indigo-300'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="sidebar-tab-pill"
                    transition={SIDEBAR_SPRING}
                    className="absolute inset-0 rounded-md bg-white dark:bg-[#1e1e26] shadow-xs border border-[var(--border-subtle)]"
                  />
                )}
                <TabIcon size={13} className="relative z-10" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Search input */}
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activeTab === 'templates'
                ? 'Search prompts & tags...'
                : activeTab === 'saved'
                ? 'Search library...'
                : 'Filter history...'
            }
            className="w-full text-xs pl-8 pr-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
          />
        </div>

        {/* Category Pills (for Templates tab) with gliding layoutId */}
        {activeTab === 'templates' && (
          <div
            className="category-pills-bar flex gap-1 overflow-x-auto text-[11px]"
            style={{ scrollbarWidth: 'thin', paddingBottom: '4px' }}
          >
            {CATEGORIES.slice(0, 8).map((cat) => {
              const isSelected = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`relative px-2.5 py-0.5 rounded-full shrink-0 transition-colors ${
                    isSelected
                      ? 'text-white font-medium'
                      : 'bg-slate-200/60 dark:bg-zinc-800/70 text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="sidebar-cat-pill"
                      transition={SIDEBAR_SPRING}
                      className="absolute inset-0 rounded-full bg-[#6366f1] dark:bg-[#7c6cf0]"
                    />
                  )}
                  <span className="relative z-10">{cat}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Main List Content */}
      <div className="flex-1 overflow-y-auto p-2 scrollbar-thin">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${activeTab}-${selectedCategory}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="space-y-1.5"
          >
        {/* TEMPLATES TAB */}
        {activeTab === 'templates' && (
          <>
            {loadingTemplates ? (
              <div className="flex items-center justify-center p-8 text-xs text-slate-400 gap-2">
                <RefreshCw size={14} className="animate-spin text-indigo-500" />
                <span>Loading domain packs...</span>
              </div>
            ) : filteredTemplates.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No templates found for "{searchQuery}"
              </div>
            ) : (
              filteredTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  onPointerMove={updateSpotlightCoords}
                  onClick={() => onSelectTemplate(tpl)}
                  className="spotlight-card group p-2.5 rounded-lg cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-1.5 mb-1">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 line-clamp-1">
                      {tpl.title}
                    </h4>
                    <span className="shrink-0 text-[10px] font-mono px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/50 dark:border-indigo-800/50">
                      {tpl.targetModel || 'All'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {tpl.goal || tpl.context || tpl.role}
                  </p>
                  <div className="flex items-center gap-1.5 mt-2 text-[10px] text-slate-400">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      {tpl.profession || tpl.group}
                    </span>
                    <span>•</span>
                    <span>{tpl.category}</span>
                  </div>
                </div>
              ))
            )}
          </>
        )}

        {/* SAVED PROMPTS TAB */}
        {activeTab === 'saved' && (
          <>
            {filteredSaved.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 space-y-1">
                <Bookmark size={20} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                <p>No saved prompts yet.</p>
                <p className="text-[10px]">Click "Save Prompt" in the editor to build your team library.</p>
              </div>
            ) : (
              filteredSaved.map((p) => (
                <div
                  key={p.id}
                  onPointerMove={updateSpotlightCoords}
                  onClick={() => onSelectSavedPrompt(p)}
                  className="spotlight-card group p-2.5 rounded-lg cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-1.5 mb-1">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 line-clamp-1">
                      {p.title}
                    </h4>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => onToggleFavorite(p.id)}
                        className="text-slate-400 hover:text-amber-500 transition-colors"
                        title={p.isFavorite ? 'Unfavorite' : 'Favorite'}
                      >
                        <Star size={13} className={p.isFavorite ? 'fill-amber-400 text-amber-500' : ''} />
                      </button>
                      <button
                        onClick={() => onDeleteSavedPrompt(p.id)}
                        className="text-slate-400 hover:text-rose-500 transition-colors opacity-0 group-hover:opacity-100"
                        title="Delete"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                    {p.goal || p.userPrompt || p.systemPrompt}
                  </p>
                  <div className="flex items-center justify-between mt-2 text-[10px] text-slate-400">
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium">
                      {p.category}
                    </span>
                    <span>{new Date(p.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>
              ))
            )}
          </>
        )}

        {/* HISTORY / REVISIONS TAB */}
        {activeTab === 'history' && (
          <>
            <div className="flex items-center justify-between px-1 py-1 mb-1">
              <span className="text-[11px] text-slate-500">Auto-saved revisions</span>
              {history.length > 0 && (
                <button
                  onClick={onClearHistory}
                  className="text-[10px] text-rose-500 hover:underline"
                >
                  Clear all
                </button>
              )}
            </div>
            {history.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 space-y-1">
                <Clock size={20} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                <p>No revisions recorded yet.</p>
                <p className="text-[10px]">Revisions are automatically captured when running prompts.</p>
              </div>
            ) : (
              history.map((entry) => (
                <div
                  key={entry.id}
                  onClick={() => onRestoreSnapshot(entry)}
                  className="group p-2 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 bg-white/50 dark:bg-slate-900/50 hover:bg-white dark:hover:bg-slate-800 cursor-pointer transition-all"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200 group-hover:text-indigo-500">
                      {entry.title || 'Draft Snapshot'}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 truncate mt-0.5">
                    {entry.state?.title || entry.state?.goal || entry.state?.userPrompt || 'Prompt State'}
                  </div>
                </div>
              ))
            )}
          </>
        )}
          </motion.div>
        </AnimatePresence>
      </div>
    </aside>
  );
}
