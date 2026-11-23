import { useState, useEffect, useCallback, useRef } from 'react';

const STORAGE_KEY = 'promptcraft_history_v2';
const MAX_HISTORY = 30;

export function usePromptHistory(currentState, onRestore) {
  const [history, setHistory] = useState(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const [currentIndex, setCurrentIndex] = useState(-1);
  const lastSavedStateRef = useRef(null);

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(0, MAX_HISTORY)));
    } catch (err) {
      console.warn('Failed to save history to storage:', err);
    }
  }, [history]);

  // Capture a snapshot
  const saveSnapshot = useCallback((title = 'Snapshot', state = currentState) => {
    if (!state) return;
    const serialized = JSON.stringify(state);
    if (serialized === lastSavedStateRef.current) return; // avoid duplicate consecutive saves
    lastSavedStateRef.current = serialized;

    const entry = {
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      title,
      state: JSON.parse(serialized),
    };

    setHistory((prev) => [entry, ...prev.slice(0, MAX_HISTORY - 1)]);
    setCurrentIndex(0);
    return entry;
  }, [currentState]);

  // Restore revision
  const restoreSnapshot = useCallback((entry) => {
    if (!entry || !entry.state) return;
    if (onRestore) onRestore(entry.state);
  }, [onRestore]);

  // Clear all history
  const clearHistory = useCallback(() => {
    setHistory([]);
    setCurrentIndex(-1);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  return {
    history,
    currentIndex,
    saveSnapshot,
    restoreSnapshot,
    clearHistory,
  };
}
