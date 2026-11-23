import React from 'react';
import {
  X,
  Wand2,
  CheckCircle,
  Sparkles,
} from 'lucide-react';

export default function CritiqueModal({
  isOpen,
  onClose,
  critiqueData,
  onApplyUpgrade,
  isLoading,
}) {
  if (!isOpen) return null;

  const {
    scores = { clarity: 7, constraints: 6, fewShot: 5, outputStructure: 6, overall: 6.2 },
    explanation = '',
    upgradedState = null,
  } = critiqueData || {};

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in-0 zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-purple-50/50 dark:bg-purple-950/30">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-purple-600 text-white">
              <Wand2 size={16} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <span>AI Prompt Diagnostic & Auto-Optimizer</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-900 text-purple-700 dark:text-purple-300">
                  Audit Report
                </span>
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {isLoading ? (
            <div className="py-16 text-center space-y-3">
              <div className="inline-block animate-spin text-purple-600">
                <Wand2 size={28} />
              </div>
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                Evaluating prompt architecture...
              </p>
              <p className="text-slate-400 text-[11px] max-w-sm mx-auto">
                Auditing clarity, constraint coverage, role boundary isolation, and schema predictability.
              </p>
            </div>
          ) : (
            <>
              {/* Scorecard Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-center space-y-1">
                  <span className="text-[11px] text-slate-500 font-medium">Clarity & Goal</span>
                  <div className="text-lg font-bold text-indigo-600 dark:text-indigo-400">
                    {scores.clarity ?? 8}/10
                  </div>
                  <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-indigo-600 h-full rounded-full"
                      style={{ width: `${(scores.clarity || 8) * 10}%` }}
                    />
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-center space-y-1">
                  <span className="text-[11px] text-slate-500 font-medium">Constraints</span>
                  <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    {scores.constraints ?? 7}/10
                  </div>
                  <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-emerald-600 h-full rounded-full"
                      style={{ width: `${(scores.constraints || 7) * 10}%` }}
                    />
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-center space-y-1">
                  <span className="text-[11px] text-slate-500 font-medium">Few-Shot Anchoring</span>
                  <div className="text-lg font-bold text-amber-600 dark:text-amber-400">
                    {scores.fewShot ?? 6}/10
                  </div>
                  <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-amber-600 h-full rounded-full"
                      style={{ width: `${(scores.fewShot || 6) * 10}%` }}
                    />
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-center space-y-1">
                  <span className="text-[11px] text-slate-500 font-medium">Output Structure</span>
                  <div className="text-lg font-bold text-purple-600 dark:text-purple-400">
                    {scores.outputStructure ?? 7}/10
                  </div>
                  <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-purple-600 h-full rounded-full"
                      style={{ width: `${(scores.outputStructure || 7) * 10}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Diagnostic Notes & Weaknesses */}
              <div className="p-3.5 rounded-lg bg-purple-50/60 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-900/50 space-y-2">
                <span className="font-semibold text-purple-900 dark:text-purple-300 flex items-center gap-1.5">
                  <Sparkles size={14} className="text-purple-500" />
                  Diagnostic Summary & Flaws Found:
                </span>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  {explanation || 'Prompt was enhanced with XML structural isolation, explicit negative constraints, and high-precision output boundaries.'}
                </p>
              </div>

              {/* Proposed Upgraded Prompt Preview */}
              {upgradedState && (
                <div className="space-y-1.5">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Proposed Upgraded Prompt Structure:
                  </span>
                  <div className="p-3 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed max-h-48 overflow-y-auto">
                    {upgradedState.systemPrompt && (
                      <div className="text-indigo-400 mb-2">
                        {upgradedState.systemPrompt}
                      </div>
                    )}
                    {upgradedState.userPrompt && (
                      <div className="text-emerald-300">
                        {upgradedState.userPrompt}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-xs transition-colors"
          >
            Keep Current Draft
          </button>

          <button
            disabled={isLoading || !upgradedState}
            onClick={() => {
              if (onApplyUpgrade) onApplyUpgrade(upgradedState);
              onClose();
            }}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-semibold text-xs shadow-xs transition-all disabled:opacity-50"
          >
            <CheckCircle size={14} />
            <span>Apply Improved Prompt</span>
          </button>
        </div>
      </div>
    </div>
  );
}
