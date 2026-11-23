import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Bookmark,
  History,
  Star,
  Trash2,
  RefreshCw,
  Clock,
  BookOpen,
} from 'lucide-react';
import {
  CATEGORIES,
  loadAllTemplates,
  searchTemplates,
} from '../lib/templateLoader';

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
      className={`flex flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 backdrop-blur-md transition-all duration-300 z-30 h-full ${
        isOpen ? 'w-80 sm:w-88' : 'w-0 -translate-x-full hidden'
      }`}
    >
      {/* Header & Tabs */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Studio Explorer
          </span>
          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            {activeTab === 'templates'
              ? `${filteredTemplates.length} templates`
              : activeTab === 'saved'
              ? `${savedPrompts.length} saved`
              : `${history.length} snapshots`}
          </span>
        </div>

        {/* Tab Buttons */}
        <div className="grid grid-cols-3 gap-1 bg-slate-200/80 dark:bg-slate-800/80 p-0.5 rounded-lg text-xs font-medium">
          <button
            onClick={() => setActiveTab('templates')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md transition-all ${
              activeTab === 'templates'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BookOpen size={13} />
            <span>Packs</span>
          </button>
          <button
            onClick={() => setActiveTab('saved')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md transition-all ${
              activeTab === 'saved'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Bookmark size={13} />
            <span>Library</span>
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md transition-all ${
              activeTab === 'history'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <History size={13} />
            <span>History</span>
          </button>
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

        {/* Category Pills (for Templates tab) */}
        {activeTab === 'templates' && (
          <div
            className="category-pills-bar flex gap-1 overflow-x-auto text-[11px]"
            style={{ scrollbarWidth: 'thin', paddingBottom: '4px' }}
          >
            {CATEGORIES.slice(0, 8).map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-2 py-0.5 rounded-full shrink-0 transition-colors ${
                  selectedCategory === cat
                    ? 'bg-indigo-600 text-white font-medium'
                    : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main List Content */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5 scrollbar-thin">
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
                  onClick={() => onSelectTemplate(tpl)}
                  className="group p-2.5 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 bg-white/60 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-800/90 cursor-pointer transition-all shadow-2xs hover:shadow-xs"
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
                  onClick={() => onSelectSavedPrompt(p)}
                  className="group p-2.5 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 bg-white/60 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-800/90 cursor-pointer transition-all shadow-2xs"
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
      </div>
    </aside>
  );
}
