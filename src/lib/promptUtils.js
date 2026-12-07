// Comprehensive pure utilities for prompt engineering, token/cost estimation,
// security & injection linting, URL state packing, and code generation.

export const VAR_RE = /\{\{([a-zA-Z0-9_-]+)\}\}/g;
export const ALLOWED_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gpt-4o',
  'gpt-4o-mini',
  'claude-3-5-sonnet',
  'claude-3-5-haiku',
];

export const MODEL_PRICING = {
  'gemini-3.8-flash': { name: 'Gemini 3.8 Flash', provider: 'gemini', inputPer1M: 0.075, outputPer1M: 0.30 },
  'gemini-3.5-flash-lite': { name: 'Gemini 3.5 Flash-Lite', provider: 'gemini', inputPer1M: 0.05, outputPer1M: 0.20 },
  'gemini-3.1-flash-lite': { name: 'Gemini 3.1 Flash-Lite', provider: 'gemini', inputPer1M: 0.0375, outputPer1M: 0.15 },
  'gpt-4o': { name: 'OpenAI GPT-4o', provider: 'openai', inputPer1M: 2.50, outputPer1M: 10.00 },
  'gpt-4o-mini': { name: 'OpenAI GPT-4o mini', provider: 'openai', inputPer1M: 0.15, outputPer1M: 0.60 },
  'claude-3-5-sonnet': { name: 'Claude 3.5 Sonnet', provider: 'anthropic', inputPer1M: 3.00, outputPer1M: 15.00 },
  'claude-3-5-haiku': { name: 'Claude 3.5 Haiku', provider: 'anthropic', inputPer1M: 0.80, outputPer1M: 4.00 },
};

/**
 * Maps template display target tags (e.g. "ChatGPT", "Claude", "Gemini", "Midjourney")
 * to actual working model identifiers, taking into account user's saved BYOK keys.
 */
export function mapTemplateModel(templateTag, currentModel, byokKeys = {}) {
  if (!templateTag) return currentModel || 'gemini-3.8-flash';
  const tag = templateTag.trim();

  if (tag === 'ChatGPT') {
    return byokKeys.openai ? 'gpt-4o' : currentModel || 'gemini-3.8-flash';
  }
  if (tag === 'Claude') {
    return byokKeys.anthropic ? 'claude-3-5-sonnet' : currentModel || 'gemini-3.8-flash';
  }
  if (tag === 'Gemini') {
    return currentModel?.startsWith('gemini-') ? currentModel : 'gemini-3.5-flash-lite';
  }
  if (tag === 'Midjourney') {
    return currentModel || 'gemini-3.8-flash';
  }
  return MODEL_PRICING[tag] ? tag : currentModel || 'gemini-3.8-flash';
}

const LIMITS = {
  role: 500,
  goal: 4000,
  context: 8000,
  constraints: 4000,
  tone: 200,
  explanation: 3000,
};

/**
 * Detects all {{variable}} placeholders from any number of text strings.
 */
export function detectVariables(...texts) {
  const found = new Set();
  for (const text of texts) {
    if (typeof text !== 'string') continue;
    for (const match of text.matchAll(VAR_RE)) {
      if (match[1]) found.add(match[1]);
    }
  }
  return [...found];
}

/**
 * Replaces {{variable}} placeholders with provided values or leaves them intact if empty.
 */
export function renderVariables(text, values = {}) {
  if (typeof text !== 'string') return '';
  return text.replace(VAR_RE, (match, key) => {
    if (Object.hasOwn(values, key) && values[key] !== undefined && values[key] !== '') {
      return String(values[key]);
    }
    return match;
  });
}

/**
 * Fast subword/character token estimator for LLMs.
 * Average across English/code is ~3.8-4 characters per token.
 */
export function estimateTokens(text) {
  if (typeof text !== 'string' || !text.trim()) return 0;
  // Count words and code punctuation
  const words = text.trim().split(/\s+/).length;
  const chars = text.length;
  // Blend char-based and word-based heuristics
  const charTokens = chars / 3.8;
  const wordTokens = words * 1.33;
  return Math.max(1, Math.round((charTokens + wordTokens) / 2));
}

/**
 * Calculates estimated cost in USD based on input and output token counts.
 */
export function calculateCost(modelName, inputTokens = 0, outputTokens = 0) {
  const cleanModel = typeof modelName === 'string' ? modelName.replace(/^models\//, '') : '';
  const pricing = MODEL_PRICING[cleanModel] || MODEL_PRICING['gemini-3.8-flash'];
  const inputCost = (inputTokens / 1_000_000) * pricing.inputPer1M;
  const outputCost = (outputTokens / 1_000_000) * pricing.outputPer1M;
  const total = inputCost + outputCost;
  return {
    inputCost,
    outputCost,
    total,
    formatted: total < 0.0001 && total > 0 ? '< $0.0001' : `$${total.toFixed(4)}`,
  };
}

/**
 * Comprehensive pre-flight security and quality linter.
 * Flags:
 * 1. Lack of structural delimiters (<context>, <instructions>, <constraints>).
 * 2. Missing negative constraints ("do not", "avoid", "never", "refrain").
 * 3. Missing explicit output format specifications.
 * 4. High-risk prompt injection: raw {{variable}} directly adjacent to instructions without XML wrapping.
 */
export function lintPromptGuardrails(promptState = {}) {
  const issues = [];
  const suggestions = [];

  const systemText = promptState.systemPrompt || promptState.role || '';
  const userText = promptState.userPrompt || promptState.goal || '';
  const contextText = promptState.context || '';
  const constraintsText = promptState.constraints || '';
  const combined = `${systemText}\n${userText}\n${contextText}\n${constraintsText}`;

  // 1. Check XML structural delimiters
  const hasXmlTags = /<([a-zA-Z0-9_-]+)>[\s\S]*?<\/\1>/.test(combined);
  if (!hasXmlTags && combined.length > 100) {
    issues.push({
      id: 'missing-delimiters',
      severity: 'warning',
      category: 'Structure',
      title: 'Missing XML structural delimiters',
      message: 'Prompts without structural tags (e.g. <instructions>, <context>) are more prone to role bleed and confusion.',
      quickFix: 'wrap-xml',
    });
    suggestions.push('Wrap instructions in <instructions> and input data in <context> tags.');
  }

  // 2. Check Negative Constraints
  const hasNegativeConstraints = /\b(do not|don't|avoid|never|refrain|exclude|omit|should not)\b/i.test(constraintsText || combined);
  if (!hasNegativeConstraints && combined.length > 80) {
    issues.push({
      id: 'missing-negative-constraints',
      severity: 'info',
      category: 'Constraints',
      title: 'No negative constraints specified',
      message: 'Explicitly defining what the model must NOT do significantly reduces hallucination and verbosity.',
      quickFix: 'add-negative-constraint',
    });
    suggestions.push('Add a negative constraint like "Do not assume missing parameters" or "Avoid conversational preamble".');
  }

  // 3. Check Output Format Specification
  const hasOutputSpec = /\b(json|markdown|table|bullet points|schema|format:|output:|yaml|csv)\b/i.test(constraintsText || combined);
  if (!hasOutputSpec && combined.length > 80) {
    issues.push({
      id: 'missing-output-spec',
      severity: 'warning',
      category: 'Formatting',
      title: 'Unspecified output format',
      message: 'Without an explicit output structure (e.g. JSON, Markdown, Table), outputs may vary unpredictably between runs.',
      quickFix: 'specify-json-format',
    });
    suggestions.push('Specify expected output format (e.g. "Respond in valid JSON matching schema" or "Use structured Markdown headers").');
  }

  // 4. Prompt Injection Risk: Raw user variables placed without boundary delimiters
  const variables = detectVariables(combined);
  for (const v of variables) {
    // If variable is outside any XML tags and appears right after instruction words
    const injectionRisk = new RegExp(`(instructions?|system|act as|rule)[:\\s]+.*\\{\\{${v}\\}\\}`, 'i').test(combined);
    if (injectionRisk && !hasXmlTags) {
      issues.push({
        id: `injection-risk-${v}`,
        severity: 'danger',
        category: 'Security',
        title: `Prompt Injection Risk in {{${v}}}`,
        message: `Variable {{${v}}} is concatenated directly with system instructions. An adversary could provide malicious instructions inside this variable to hijack model control.`,
        quickFix: 'isolate-variable',
        variable: v,
      });
      suggestions.push(`Isolate {{${v}}} inside <user_input name="${v}">{{${v}}}</user_input> tags.`);
    }
  }

  // Calculate Quality & Security Score (100 base)
  let score = 100;
  for (const issue of issues) {
    if (issue.severity === 'danger') score -= 25;
    else if (issue.severity === 'warning') score -= 12;
    else if (issue.severity === 'info') score -= 5;
  }
  score = Math.max(10, Math.min(100, score));

  return {
    score,
    issues,
    suggestions,
    passed: issues.filter((i) => i.severity === 'danger').length === 0,
  };
}

/**
 * Validates types and lengths of the model's JSON, and reports placeholders it dropped.
 */
export function parseEnhancement(rawJson, original = {}) {
  let data;
  try {
    data = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
  } catch {
    throw new Error('Enhancement response is not valid JSON.');
  }

  const out = {};
  for (const [key, max] of Object.entries(LIMITS)) {
    if (typeof data?.[key] !== 'string') {
      throw new Error(`Enhancement response is missing "${key}".`);
    }
    out[key] = data[key].slice(0, max);
  }

  const before = detectVariables(
    original.role || '',
    original.goal || '',
    original.context || '',
    original.constraints || '',
    original.tone || ''
  );
  const after = new Set(
    detectVariables(out.role, out.goal, out.context, out.constraints, out.tone)
  );
  out.droppedVariables = before.filter((v) => !after.has(v));
  return out;
}

const str = (v, max = 5000) => (typeof v === 'string' ? v.slice(0, max) : '');

/**
 * Coerces one stored record into a known-good shape, or returns null if unusable.
 */
export function sanitizePrompt(p) {
  if (!p || typeof p !== 'object') return null;
  const score = Number(p.qualityScore);
  return {
    id: str(p.id, 64) || `saved-${crypto.randomUUID()}`,
    title: str(p.title, 200) || 'Untitled Prompt',
    category: str(p.category, 40) || 'Productivity',
    targetModel: str(p.targetModel, 40) || 'gemini-3.8-flash',
    systemPrompt: str(p.systemPrompt, 10000) || (p.role ? `Act as ${p.role}.` : ''),
    userPrompt: str(p.userPrompt, 15000) || str(p.goal, 5000),
    role: str(p.role, LIMITS.role),
    goal: str(p.goal, LIMITS.goal),
    context: str(p.context, LIMITS.context),
    constraints: str(p.constraints, LIMITS.constraints),
    tone: str(p.tone, LIMITS.tone),
    fewShotExamples: Array.isArray(p.fewShotExamples) ? p.fewShotExamples : [],
    chainSteps: Array.isArray(p.chainSteps) ? p.chainSteps : [],
    jsonSchema: p.jsonSchema || null,
    tags: Array.isArray(p.tags) ? p.tags.filter((t) => typeof t === 'string').slice(0, 10) : [],
    isFavorite: p.isFavorite === true,
    qualityScore: Number.isFinite(score) ? Math.min(100, Math.max(0, score)) : 0,
    createdAt: Number.isNaN(Date.parse(p.createdAt)) ? new Date().toISOString() : p.createdAt,
  };
}

/**
 * Never throws: blocked storage, bad JSON, or a non-array all fall back.
 */
export function loadSavedPrompts(fallback = []) {
  try {
    const raw = JSON.parse(localStorage.getItem('promptcraft_saved') ?? 'null');
    return Array.isArray(raw) ? raw.map(sanitizePrompt).filter(Boolean) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Safely persists prompts to localStorage.
 */
export function savePromptsToStorage(prompts) {
  try {
    localStorage.setItem('promptcraft_saved', JSON.stringify(prompts));
    return true;
  } catch (err) {
    console.error('Failed to save prompts to storage:', err);
    return false;
  }
}

/**
 * Reads user theme preference.
 */
export function readTheme() {
  try {
    return localStorage.getItem('promptcraft_theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'dark'; // Default to sleek dark IDE mode
  }
}

/**
 * Assembles structured prompt components into a single executable prompt string.
 */
export function assemblePrompt(s = {}, values = {}) {
  if (s.targetModel === 'Midjourney') {
    const out = `/imagine prompt: ${s.goal || s.userPrompt || ''} ${s.context || ''} ${s.constraints || ''} --ar 16:9 --v 6.0`.replace(/\s+/g, ' ');
    return renderVariables(out, values);
  }

  // Few-shot representation
  let fewShotText = '';
  if (Array.isArray(s.fewShotExamples) && s.fewShotExamples.length > 0) {
    fewShotText = s.fewShotExamples
      .filter((ex) => ex.input || ex.output)
      .map(
        (ex, i) =>
          `<example id="${i + 1}">\n<input>\n${ex.input}\n</input>\n<output>\n${ex.output}\n</output>\n</example>`
      )
      .join('\n\n');
  }

  // Schema representation
  let schemaText = '';
  if (s.jsonSchema && Object.keys(s.jsonSchema).length > 0) {
    schemaText = `\n\n<output_json_schema>\n${typeof s.jsonSchema === 'string' ? s.jsonSchema : JSON.stringify(s.jsonSchema, null, 2)}\n</output_json_schema>`;
  }

  // File attachments
  let attachmentsText = '';
  if (Array.isArray(s.attachments) && s.attachments.length > 0) {
    attachmentsText = s.attachments
      .filter((att) => att.type === 'text')
      .map((att) => `<document name="${att.name}">\n${att.content}\n</document>`)
      .join('\n\n');
  }

  const prefix = s.targetModel?.includes('claude') || s.targetModel === 'Claude'
    ? '<system_instructions>\nYou are an expert assistant. Follow instructions with meticulous care.\n</system_instructions>\n\n'
    : '';

  // Pro mode system / user prompt separation or guided builder fields
  const systemPart = s.systemPrompt
    ? `[SYSTEM / INSTRUCTIONS]\n${s.systemPrompt}\n\n`
    : (s.role ? `[ROLE / PERSONA]\nAct as ${s.role}.\n\n` : '');

  const userPart = s.userPrompt
    ? `[USER REQUEST / TASK]\n${s.userPrompt}\n\n`
    : (s.goal ? `[GOAL / OBJECTIVE]\n${s.goal}\n\n` : '');

  const contextPart = attachmentsText
    ? `[ATTACHED CONTEXT]\n${attachmentsText}\n\n${s.context ? `[CONTEXT & BACKGROUND]\n${s.context}\n\n` : ''}`
    : (s.context ? `[CONTEXT & BACKGROUND]\n${s.context}\n\n` : '');

  const constraintsPart = s.constraints ? `[CONSTRAINTS & FORMATTING]\n${s.constraints}\n\n` : '';
  const tonePart = s.tone ? `[TONE & STYLE]\nAdopt a ${s.tone} tone.\n\n` : '';
  const fewShotPart = fewShotText ? `[FEW-SHOT EXAMPLES]\n${fewShotText}\n\n` : '';

  const assembled = (
    prefix +
    systemPart +
    userPart +
    contextPart +
    constraintsPart +
    tonePart +
    fewShotPart +
    schemaText
  ).trim();

  return renderVariables(assembled, values);
}

/**
 * Compiles the complete, ready-to-paste prompt from either Guided Mode or Pro Mode,
 * substituting {{variable}} placeholders with live values (preserving empty {{variable}})
 * and including attached document blocks and any multi-step chain definitions.
 */
export function compileFinalPrompt(state = {}, values = {}) {
  const resolvedValues = values && Object.keys(values).length > 0
    ? values
    : (state.variableValues || {});

  const base = assemblePrompt(state, resolvedValues);

  let chainText = '';
  if (Array.isArray(state.chainSteps) && state.chainSteps.length > 0) {
    const steps = state.chainSteps
      .filter((step) => step.prompt && step.prompt.trim())
      .map((step, i) => `<step index="${i + 1}" name="${step.name || `Step ${i + 1}`}">\n${step.prompt}\n</step>`)
      .join('\n\n');
    if (steps) {
      chainText = `\n\n[WORKFLOW CHAIN]\n${renderVariables(steps, resolvedValues)}`;
    }
  }

  return `${base}${chainText}`.trim();
}

/**
 * Builds enhancement prompt for AI auto-optimizer.
 */
export function buildEnhanceQuery(s) {
  return (
    `Optimize these prompt components for ${s.targetModel || 'AI'}. Make the goal actionable, ` +
    `context rich, and constraints highly structured with XML isolation.\n<user_prompt_fields>\n` +
    `Role: ${s.role || s.systemPrompt || ''}\nGoal: ${s.goal || s.userPrompt || ''}\nContext: ${s.context || ''}\nConstraints: ${s.constraints || ''}\nTone: ${s.tone || ''}\n` +
    `</user_prompt_fields>`
  );
}

/**
 * Packs prompt state into a shareable URL hash string.
 */
export function packPromptStateToUrl(state = {}, values = {}) {
  try {
    const payload = {
      title: state.title,
      targetModel: state.targetModel,
      systemPrompt: state.systemPrompt,
      userPrompt: state.userPrompt,
      role: state.role,
      goal: state.goal,
      context: state.context,
      constraints: state.constraints,
      tone: state.tone,
      temperature: state.temperature,
      topP: state.topP,
      fewShotExamples: state.fewShotExamples,
      jsonSchema: state.jsonSchema,
      values,
    };
    const jsonStr = JSON.stringify(payload);
    // Base64 encode safely for URL
    const encoded = btoa(encodeURIComponent(jsonStr));
    return `#state=${encoded}`;
  } catch (err) {
    console.error('Failed to pack prompt state to URL:', err);
    return '';
  }
}

/**
 * Unpacks prompt state from a shareable URL hash.
 */
export function unpackPromptStateFromUrl(hashString) {
  try {
    if (!hashString || !hashString.includes('#state=')) return null;
    const raw = hashString.split('#state=')[1];
    if (!raw) return null;
    const decoded = decodeURIComponent(atob(raw));
    return JSON.parse(decoded);
  } catch (err) {
    console.error('Failed to unpack state from URL:', err);
    return null;
  }
}

/**
 * Generates ready-to-run SDK snippets in TypeScript, Python, and cURL.
 */
export function generateCodeSnippets({ promptText, systemPrompt, targetModel = 'gemini-3.8-flash', temperature = 0.7, topP = 0.95, jsonSchema = null }) {
  const isOpenAI = targetModel.includes('gpt');

  // cURL snippet
  const curlSnippet = isOpenAI
    ? `curl https://api.openai.com/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer $OPENAI_API_KEY" \\
  -d '{
    "model": "${targetModel}",
    "temperature": ${temperature},
    "top_p": ${topP},
    "messages": [
      ${systemPrompt ? `{"role": "system", "content": ${JSON.stringify(systemPrompt)}},` : ''}
      {"role": "user", "content": ${JSON.stringify(promptText)}}
    ]${jsonSchema ? `,\n    "response_format": {"type": "json_object"}` : ''}
  }'`
    : `curl "https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=$GEMINI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "contents": [{"role": "user", "parts": [{"text": ${JSON.stringify(promptText)}}]}],
    ${systemPrompt ? `"systemInstruction": {"parts": [{"text": ${JSON.stringify(systemPrompt)}}]},` : ''}
    "generationConfig": {
      "temperature": ${temperature},
      "topP": ${topP}${jsonSchema ? `,\n      "responseMimeType": "application/json",\n      "responseSchema": ${JSON.stringify(jsonSchema)}` : ''}
    }
  }'`;

  // TypeScript snippet
  const tsSnippet = isOpenAI
    ? `import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function runPrompt() {
  const completion = await openai.chat.completions.create({
    model: '${targetModel}',
    temperature: ${temperature},
    top_p: ${topP},
    messages: [
      ${systemPrompt ? `{ role: 'system', content: ${JSON.stringify(systemPrompt)} },` : ''}
      { role: 'user', content: ${JSON.stringify(promptText)} },
    ],
    ${jsonSchema ? `response_format: { type: 'json_object' },` : ''}
  });

  console.log(completion.choices[0].message.content);
}

runPrompt();`
    : `import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

async function runPrompt() {
  const response = await ai.models.generateContent({
    model: '${targetModel}',
    contents: ${JSON.stringify(promptText)},
    config: {
      temperature: ${temperature},
      topP: ${topP},
      ${systemPrompt ? `systemInstruction: ${JSON.stringify(systemPrompt)},` : ''}
      ${jsonSchema ? `responseMimeType: 'application/json',\n      responseSchema: ${JSON.stringify(jsonSchema, null, 6)},` : ''}
    }
  });

  console.log(response.text);
}

runPrompt();`;

  // Python snippet
  const pythonSnippet = isOpenAI
    ? `import os
from openai import OpenAI

client = OpenAI(api_key=os.environ.get("OPENAI_API_KEY"))

response = client.chat.completions.create(
    model="${targetModel}",
    temperature=${temperature},
    top_p=${topP},
    messages=[
        ${systemPrompt ? `{"role": "system", "content": ${JSON.stringify(systemPrompt)}},` : ''}
        {"role": "user", "content": ${JSON.stringify(promptText)}},
    ],
    ${jsonSchema ? `response_format={"type": "json_object"},` : ''}
)

print(response.choices[0].message.content)`
    : `from google import genai
from google.genai import types
import os

client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY"))

response = client.models.generate_content(
    model="${targetModel}",
    contents=${JSON.stringify(promptText)},
    config=types.GenerateContentConfig(
        temperature=${temperature},
        top_p=${topP},
        ${systemPrompt ? `system_instruction=${JSON.stringify(systemPrompt)},` : ''}
        ${jsonSchema ? `response_mime_type="application/json",\n        response_schema=${JSON.stringify(jsonSchema)},` : ''}
    ),
)

print(response.text)`;

  return {
    curl: curlSnippet,
    typescript: tsSnippet,
    python: pythonSnippet,
  };
}
