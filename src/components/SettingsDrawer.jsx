import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Sliders,
  Database,
  Plus,
  Trash2,
  Shield,
  Eye,
  EyeOff,
} from 'lucide-react';
import { MODEL_PRICING } from '../lib/promptUtils';

const DRAWER_SPRING = { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 };

export default function SettingsDrawer({
  isOpen,
  onClose,
  modelParams,
  onChangeModelParams,
  byokKeys,
  onChangeByokKeys,
  accessCode,
  onChangeAccessCode,
  jsonSchema,
  onChangeJsonSchema,
}) {
  const [activeTab, setActiveTab] = useState('models'); // 'models' | 'byok' | 'schema'
  const [showKey, setShowKey] = useState({ gemini: false, openai: false, anthropic: false });

  // Schema builder helpers
  const schemaObj = typeof jsonSchema === 'object' && jsonSchema !== null ? jsonSchema : { type: 'OBJECT', properties: {}, required: [] };
  const properties = schemaObj.properties || {};
  const requiredList = Array.isArray(schemaObj.required) ? schemaObj.required : [];

  const addSchemaProperty = () => {
    const propName = `field_${Object.keys(properties).length + 1}`;
    const nextProps = { ...properties, [propName]: { type: 'STRING', description: '' } };
    onChangeJsonSchema({
      ...schemaObj,
      properties: nextProps,
      required: [...requiredList, propName],
    });
  };

  const updateSchemaProperty = (key, field, val) => {
    const prop = { ...(properties[key] || { type: 'STRING' }), [field]: val };
    onChangeJsonSchema({
      ...schemaObj,
      properties: { ...properties, [key]: prop },
    });
  };

  const renameSchemaProperty = (oldKey, newKey) => {
    if (!newKey || oldKey === newKey) return;
    const nextProps = {};
    for (const [k, v] of Object.entries(properties)) {
      if (k === oldKey) nextProps[newKey] = v;
      else nextProps[k] = v;
    }
    const nextReq = requiredList.map((k) => (k === oldKey ? newKey : k));
    onChangeJsonSchema({
      ...schemaObj,
      properties: nextProps,
      required: nextReq,
    });
  };

  const removeSchemaProperty = (key) => {
    const nextProps = { ...properties };
    delete nextProps[key];
    const nextReq = requiredList.filter((k) => k !== key);
    onChangeJsonSchema({
      ...schemaObj,
      properties: nextProps,
      required: nextReq,
    });
  };

  const toggleRequired = (key) => {
    const nextReq = requiredList.includes(key)
      ? requiredList.filter((k) => k !== key)
      : [...requiredList, key];
    onChangeJsonSchema({
      ...schemaObj,
      required: nextReq,
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-md"
        >
          <motion.div
            key="settings-panel"
            initial={{ x: '100%', opacity: 0.8 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.8 }}
            transition={DRAWER_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="studio-chrome w-full max-w-md h-full shadow-2xl flex flex-col border-l"
          >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Sliders size={16} className="text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Studio & Model Settings
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X size={16} />
          </button>
        </div>

        {/* Settings Navigation Tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-1 text-xs font-medium">
          <button
            onClick={() => setActiveTab('models')}
            className={`flex-1 py-1.5 rounded-md text-center transition-all ${
              activeTab === 'models'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Parameters
          </button>
          <button
            onClick={() => setActiveTab('byok')}
            className={`flex-1 py-1.5 rounded-md text-center transition-all ${
              activeTab === 'byok'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            BYOK API Keys
          </button>
          <button
            onClick={() => setActiveTab('schema')}
            className={`flex-1 py-1.5 rounded-md text-center transition-all ${
              activeTab === 'schema'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            JSON Schema
          </button>
        </div>

        {/* Content body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* TAB 1: MODEL PARAMETERS */}
          {activeTab === 'models' && (
            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Active Model
                </label>
                <select
                  value={modelParams.model || 'gemini-3.8-flash'}
                  onChange={(e) => onChangeModelParams({ ...modelParams, model: e.target.value })}
                  className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {Object.entries(MODEL_PRICING).map(([key, info]) => {
                    const isCustomProvider = info.provider === 'openai' || info.provider === 'anthropic';
                    const hasKey = info.provider === 'openai' ? Boolean(byokKeys.openai) : info.provider === 'anthropic' ? Boolean(byokKeys.anthropic) : true;
                    const statusText = isCustomProvider ? (hasKey ? ' [Ready - BYOK]' : ' [Requires BYOK Key]') : '';
                    return (
                      <option key={key} value={key}>
                        {info.name} ({key}){statusText}
                      </option>
                    );
                  })}
                  {!MODEL_PRICING[modelParams.model] && Boolean(modelParams.model) && (
                    <option value={modelParams.model}>
                      Custom: {modelParams.model}
                    </option>
                  )}
                </select>

                {/* Custom Model ID Text Input */}
                <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/60">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Custom Model ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={!MODEL_PRICING[modelParams.model] ? (modelParams.model || '') : ''}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      if (val) {
                        onChangeModelParams({ ...modelParams, model: val });
                      } else {
                        onChangeModelParams({ ...modelParams, model: 'gemini-3.8-flash' });
                      }
                    }}
                    placeholder="e.g. gemini-2.5-flash, gpt-4.5-preview"
                    className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Test any active model from Google ListModels or custom OpenAI/Anthropic checkpoints.
                  </p>
                </div>

                {/* BYOK Status Hint if selected model requires key */}
                {(() => {
                  const currentInfo = MODEL_PRICING[modelParams.model];
                  if (!currentInfo) return null;
                  if (currentInfo.provider === 'openai' && !byokKeys.openai) {
                    return (
                      <div className="mt-1.5 p-2 rounded bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-700 dark:text-amber-300 flex items-center justify-between">
                        <span>Requires OpenAI BYOK key to run.</span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('byok')}
                          className="underline font-semibold hover:text-amber-900 dark:hover:text-amber-100"
                        >
                          Add Key
                        </button>
                      </div>
                    );
                  }
                  if (currentInfo.provider === 'anthropic' && !byokKeys.anthropic) {
                    return (
                      <div className="mt-1.5 p-2 rounded bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-700 dark:text-amber-300 flex items-center justify-between">
                        <span>Requires Anthropic BYOK key to run.</span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('byok')}
                          className="underline font-semibold hover:text-amber-900 dark:hover:text-amber-100"
                        >
                          Add Key
                        </button>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              {/* Temperature Slider */}
              <div className="space-y-1">
                <div className="flex justify-between">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Temperature: {modelParams.temperature ?? 0.7}
                  </label>
                  <span className="text-slate-400">
                    {modelParams.temperature < 0.3 ? 'Deterministic' : modelParams.temperature > 1.0 ? 'Creative' : 'Balanced'}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.0"
                  max="2.0"
                  step="0.05"
                  value={modelParams.temperature ?? 0.7}
                  onChange={(e) => onChangeModelParams({ ...modelParams, temperature: parseFloat(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>

              {/* Top-P Slider */}
              <div className="space-y-1">
                <div className="flex justify-between">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Top-P: {modelParams.topP ?? 0.95}
                  </label>
                </div>
                <input
                  type="range"
                  min="0.0"
                  max="1.0"
                  step="0.05"
                  value={modelParams.topP ?? 0.95}
                  onChange={(e) => onChangeModelParams({ ...modelParams, topP: parseFloat(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>

              {/* Max Output Tokens */}
              <div className="space-y-1">
                <div className="flex justify-between">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Max Output Tokens: {modelParams.maxTokens ?? 2048}
                  </label>
                </div>
                <input
                  type="range"
                  min="256"
                  max="8192"
                  step="256"
                  value={modelParams.maxTokens ?? 2048}
                  onChange={(e) => onChangeModelParams({ ...modelParams, maxTokens: parseInt(e.target.value, 10) })}
                  className="w-full accent-indigo-600"
                />
              </div>

              {/* Access Code */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Team Access Code (for /api/gemini)
                </label>
                <input
                  type="password"
                  value={accessCode || ''}
                  onChange={(e) => onChangeAccessCode(e.target.value)}
                  placeholder="Enter team access code..."
                  className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Required when using the hosted proxy without custom BYOK keys.
                </p>
              </div>
            </div>
          )}

          {/* TAB 2: BYOK KEYS */}
          {activeTab === 'byok' && (
            <div className="space-y-3.5 text-xs">
              <div className="p-2.5 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 text-[11px] text-indigo-900 dark:text-indigo-300 space-y-1">
                <span className="font-semibold flex items-center gap-1">
                  <Shield size={12} className="text-indigo-500" />
                  Direct Client-Side Keys (Encrypted in LocalStorage)
                </span>
                <p className="leading-relaxed">
                  Keys are stored exclusively in your browser and sent directly to model providers, bypassing rate limits.
                </p>
              </div>

              {/* Gemini Key */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Google Gemini API Key
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowKey((p) => ({ ...p, gemini: !p.gemini }))}
                    className="text-[10px] text-slate-400 hover:text-slate-600 flex items-center gap-1"
                  >
                    {showKey.gemini ? <EyeOff size={11} /> : <Eye size={11} />}
                    {showKey.gemini ? 'Hide' : 'Show'}
                  </button>
                </div>
                <input
                  type={showKey.gemini ? 'text' : 'password'}
                  value={byokKeys.gemini || ''}
                  onChange={(e) => onChangeByokKeys({ ...byokKeys, gemini: e.target.value })}
                  placeholder="AIzaSy..."
                  className="w-full font-mono text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              {/* OpenAI Key */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    OpenAI API Key
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowKey((p) => ({ ...p, openai: !p.openai }))}
                    className="text-[10px] text-slate-400 hover:text-slate-600 flex items-center gap-1"
                  >
                    {showKey.openai ? <EyeOff size={11} /> : <Eye size={11} />}
                    {showKey.openai ? 'Hide' : 'Show'}
                  </button>
                </div>
                <input
                  type={showKey.openai ? 'text' : 'password'}
                  value={byokKeys.openai || ''}
                  onChange={(e) => onChangeByokKeys({ ...byokKeys, openai: e.target.value })}
                  placeholder="sk-proj-..."
                  className="w-full font-mono text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              {/* OpenAI Compatible Base URL */}
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  OpenAI-Compatible Base URL (Optional)
                </label>
                <input
                  type="text"
                  value={byokKeys.openaiBaseUrl || ''}
                  onChange={(e) => onChangeByokKeys({ ...byokKeys, openaiBaseUrl: e.target.value })}
                  placeholder="https://api.openai.com/v1 or http://localhost:11434/v1"
                  className="w-full font-mono text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              {/* Anthropic Key */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Anthropic API Key
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowKey((p) => ({ ...p, anthropic: !p.anthropic }))}
                    className="text-[10px] text-slate-400 hover:text-slate-600 flex items-center gap-1"
                  >
                    {showKey.anthropic ? <EyeOff size={11} /> : <Eye size={11} />}
                    {showKey.anthropic ? 'Hide' : 'Show'}
                  </button>
                </div>
                <input
                  type={showKey.anthropic ? 'text' : 'password'}
                  value={byokKeys.anthropic || ''}
                  onChange={(e) => onChangeByokKeys({ ...byokKeys, anthropic: e.target.value })}
                  placeholder="sk-ant-..."
                  className="w-full font-mono text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {/* TAB 3: JSON SCHEMA BUILDER */}
          {activeTab === 'schema' && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Expected Output Schema
                </span>
                <button
                  onClick={addSchemaProperty}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 font-medium hover:bg-indigo-100"
                >
                  <Plus size={12} />
                  <span>Add Field</span>
                </button>
              </div>

              {Object.keys(properties).length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg space-y-1">
                  <Database size={20} className="mx-auto text-slate-300 dark:text-slate-600 mb-1" />
                  <p>No JSON schema constraints defined.</p>
                  <p className="text-[10px]">Add fields to enforce structured JSON responses.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {Object.entries(properties).map(([fieldName, prop]) => (
                    <div
                      key={fieldName}
                      className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={fieldName}
                          onChange={(e) => renameSchemaProperty(fieldName, e.target.value)}
                          className="flex-1 font-mono text-xs p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold"
                        />
                        <select
                          value={prop.type || 'STRING'}
                          onChange={(e) => updateSchemaProperty(fieldName, 'type', e.target.value)}
                          className="text-xs p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        >
                          <option value="STRING">STRING</option>
                          <option value="NUMBER">NUMBER</option>
                          <option value="BOOLEAN">BOOLEAN</option>
                          <option value="ARRAY">ARRAY</option>
                          <option value="OBJECT">OBJECT</option>
                        </select>
                        <button
                          onClick={() => removeSchemaProperty(fieldName)}
                          className="text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      <div className="flex items-center gap-3 text-[11px]">
                        <label className="flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-400">
                          <input
                            type="checkbox"
                            checked={requiredList.includes(fieldName)}
                            onChange={() => toggleRequired(fieldName)}
                            className="rounded accent-indigo-600"
                          />
                          <span>Required</span>
                        </label>
                        <input
                          type="text"
                          value={prop.description || ''}
                          onChange={(e) => updateSchemaProperty(fieldName, 'description', e.target.value)}
                          placeholder="Description / constraints..."
                          className="flex-1 text-[11px] px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Schema JSON Preview */}
              {Object.keys(properties).length > 0 && (
                <div className="pt-2">
                  <span className="text-[10px] text-slate-400 uppercase font-mono">Schema Preview</span>
                  <pre className="mt-1 p-2 rounded bg-slate-900 text-indigo-300 font-mono text-[10px] overflow-x-auto max-h-36">
                    {JSON.stringify(schemaObj, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
