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

const escapeXmlAttr = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const parseFiniteClamped = (value, fallback, min, max) => {
  if (typeof value === 'boolean' || value === null || value === '') return fallback;
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
};

const shellQuote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;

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
  return Object.hasOwn(MODEL_PRICING, tag) ? tag : currentModel || 'gemini-3.8-flash';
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
  const words = text.trim().split(/\s+/).length;
  const chars = text.length;
  const charTokens = chars / 3.8;
  const wordTokens = words * 1.33;
  return Math.max(1, Math.round((charTokens + wordTokens) / 2));
}

/**
 * Calculates estimated cost in USD based on input and output token counts.
 */
export function calculateCost(modelName, inputTokens = 0, outputTokens = 0) {
  const cleanModel = typeof modelName === 'string' ? modelName.replace(/^models\//, '') : '';
  const pricing = Object.hasOwn(MODEL_PRICING, cleanModel)
    ? MODEL_PRICING[cleanModel]
    : MODEL_PRICING['gemini-3.8-flash'];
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
 */
export function lintPromptGuardrails(promptState = {}) {
  const issues = [];
  const suggestions = [];

  const systemText = promptState.systemPrompt || promptState.role || '';
  const userText = promptState.userPrompt || promptState.goal || '';
  const contextText = promptState.context || '';
  const constraintsText = promptState.constraints || '';
  const combined = `${systemText}\n${userText}\n${contextText}\n${constraintsText}`;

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

  const variables = detectVariables(combined);
  for (const v of variables) {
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
    return 'dark';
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

  let schemaText = '';
  if (s.jsonSchema && Object.keys(s.jsonSchema).length > 0) {
    schemaText = `\n\n<output_json_schema>\n${typeof s.jsonSchema === 'string' ? s.jsonSchema : JSON.stringify(s.jsonSchema, null, 2)}\n</output_json_schema>`;
  }

  let attachmentsText = '';
  if (Array.isArray(s.attachments) && s.attachments.length > 0) {
    attachmentsText = s.attachments
      .filter((att) => att.type === 'text')
      .map((att) => `<document name="${escapeXmlAttr(att.name)}">\n${att.content}\n</document>`)
      .join('\n\n');
  }

  const prefix = s.targetModel?.includes('claude') || s.targetModel === 'Claude'
    ? '<system_instructions>\nYou are an expert assistant. Follow instructions with meticulous care.\n</system_instructions>\n\n'
    : '';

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

export const PROMPT_DIALECTS = [
  { id: 'standard', label: 'Standard', description: 'Balanced section headers for any LLM' },
  { id: 'claude', label: 'Claude XML', description: 'Structured XML tags with isolated inputs' },
  { id: 'gpt', label: 'GPT Markdown', description: 'Clean Markdown headings & imperative style' },
  { id: 'gemini', label: 'Gemini Blocks', description: 'Context-first ### delimiter blocks' },
  { id: 'compact', label: 'Compact', description: 'Minimal tokens without redundant labels' },
];

/**
 * Extracts normalized, variable-substituted prompt parts for dialect formatting
 * and per-section token budget analysis.
 */
function extractPromptParts(state = {}, values = {}) {
  const s = state || {};
  const v = values || {};

  const examples = Array.isArray(s.fewShotExamples)
    ? s.fewShotExamples
        .filter((ex) => ex && (ex.input || ex.output))
        .map((ex, i) => ({
          index: i + 1,
          input: renderVariables(ex.input || '', v).trim(),
          output: renderVariables(ex.output || '', v).trim(),
        }))
    : [];

  const documents = Array.isArray(s.attachments)
    ? s.attachments
        .filter((att) => att && att.type === 'text' && att.content)
        .map((att) => ({
          name: att.name || 'document.txt',
          content: String(att.content).trim(),
        }))
    : [];

  const chainSteps = Array.isArray(s.chainSteps)
    ? s.chainSteps
        .filter((step) => step && step.prompt && step.prompt.trim())
        .map((step, i) => ({
          index: i + 1,
          name: step.name || `Step ${i + 1}`,
          prompt: renderVariables(step.prompt, v).trim(),
        }))
    : [];

  const schemaRaw =
    s.jsonSchema && typeof s.jsonSchema === 'string'
      ? s.jsonSchema.trim()
      : s.jsonSchema && Object.keys(s.jsonSchema).length > 0
      ? JSON.stringify(s.jsonSchema, null, 2)
      : '';

  return {
    role: renderVariables(s.role || '', v).trim(),
    system: renderVariables(s.systemPrompt || '', v).trim(),
    instructions: renderVariables(s.userPrompt || s.goal || '', v).trim(),
    context: renderVariables(s.context || '', v).trim(),
    constraints: renderVariables(s.constraints || '', v).trim(),
    tone: renderVariables(s.tone || '', v).trim(),
    outputFormat: schemaRaw,
    examples,
    documents,
    chainSteps,
  };
}

/**
 * Formats extracted prompt parts into one of 5 offline LLM dialects.
 */
export function formatPromptDialect(parts = {}, dialect = 'standard') {
  const {
    role = '',
    system = '',
    instructions = '',
    context = '',
    constraints = '',
    tone = '',
    outputFormat = '',
    examples = [],
    documents = [],
    chainSteps = [],
  } = parts;

  const docsXml = documents
    .map((d) => `<document name="${escapeXmlAttr(d.name)}">\n${d.content}\n</document>`)
    .join('\n\n');

  const docsMd = documents
    .map((d) => `#### ${d.name}\n\`\`\`\n${d.content}\n\`\`\``)
    .join('\n\n');

  const examplesXml = examples
    .map((ex) => `<example id="${ex.index}">\n<input>\n${ex.input}\n</input>\n<output>\n${ex.output}\n</output>\n</example>`)
    .join('\n\n');

  const examplesMd = examples
    .map((ex) => `**Example ${ex.index}**\n- Input: ${ex.input}\n- Output: ${ex.output}`)
    .join('\n\n');

  const chainBlock = chainSteps
    .map((st) => `<step index="${st.index}" name="${escapeXmlAttr(st.name)}">\n${st.prompt}\n</step>`)
    .join('\n\n');

  const effectiveRole = role || '';
  const effectiveSystem = system || '';
  const effectiveConstraints = [constraints, tone ? `Tone: ${tone}.` : ''].filter(Boolean).join('\n');

  if (dialect === 'claude') {
    const blocks = [];
    if (effectiveRole) blocks.push(`<role>\n${effectiveRole}\n</role>`);
    if (effectiveSystem) blocks.push(`<system>\n${effectiveSystem}\n</system>`);
    if (docsXml) blocks.push(`<documents>\n${docsXml}\n</documents>`);
    if (context) blocks.push(`<context>\n${context}\n</context>`);
    if (instructions) blocks.push(`<instructions>\n${instructions}\n</instructions>`);
    if (effectiveConstraints) blocks.push(`<constraints>\n${effectiveConstraints}\n</constraints>`);
    if (examplesXml) blocks.push(`<examples>\n${examplesXml}\n</examples>`);
    if (outputFormat) blocks.push(`<output_format>\n${outputFormat}\n</output_format>`);
    if (chainBlock) blocks.push(`<workflow_chain>\n${chainBlock}\n</workflow_chain>`);
    return blocks.join('\n\n').trim();
  }

  if (dialect === 'gpt') {
    const blocks = [];
    const roleBody = [effectiveRole, effectiveSystem].filter(Boolean).join('\n\n');
    if (roleBody) blocks.push(`## Role\n${roleBody}`);
    const ctxBody = [context, docsMd].filter(Boolean).join('\n\n');
    if (ctxBody) blocks.push(`## Context\n${ctxBody}`);
    if (instructions) blocks.push(`## Instructions\n${instructions}`);
    if (effectiveConstraints) blocks.push(`## Constraints\n${effectiveConstraints}`);
    if (examplesMd) blocks.push(`## Examples\n${examplesMd}`);
    if (outputFormat) blocks.push(`## Output Format\n\`\`\`json\n${outputFormat}\n\`\`\``);
    if (chainSteps.length) {
      blocks.push(
        `## Workflow Steps\n${chainSteps.map((st) => `${st.index}. **${st.name}:** ${st.prompt}`).join('\n')}`
      );
    }
    return blocks.join('\n\n').trim();
  }

  if (dialect === 'gemini') {
    const blocks = [];
    const contextFirst = [
      effectiveRole ? `Role: ${effectiveRole}` : '',
      effectiveSystem,
      docsXml,
      context,
    ]
      .filter(Boolean)
      .join('\n\n');
    if (contextFirst) blocks.push(`### CONTEXT\n${contextFirst}`);
    if (instructions) blocks.push(`### TASK\n${instructions}`);
    if (examplesXml) blocks.push(`### EXAMPLES\n${examplesXml}`);
    if (effectiveConstraints) blocks.push(`### CONSTRAINTS\n${effectiveConstraints}`);
    if (outputFormat) blocks.push(`### OUTPUT FORMAT\n${outputFormat}`);
    if (chainSteps.length) {
      blocks.push(
        `### WORKFLOW\n${chainSteps.map((st) => `Step ${st.index} (${st.name}): ${st.prompt}`).join('\n')}`
      );
    }
    return blocks.join('\n\n').trim();
  }

  if (dialect === 'compact') {
    return [
      effectiveRole ? `Role: ${effectiveRole}` : '',
      effectiveSystem,
      documents.map((d) => `[${d.name}] ${d.content}`).join('\n'),
      context,
      instructions,
      effectiveConstraints,
      examples.map((ex) => `Ex${ex.index}: ${ex.input} => ${ex.output}`).join('\n'),
      outputFormat ? `Schema: ${outputFormat.replace(/\s+/g, ' ')}` : '',
      chainSteps.map((st) => `S${st.index}(${st.name}): ${st.prompt}`).join('\n'),
    ]
      .filter(Boolean)
      .join('\n')
      .replace(/\n{2,}/g, '\n')
      .replace(/[ \t]+$/gm, '')
      .trim();
  }

  const blocks = [];
  if (effectiveSystem) blocks.push(`[SYSTEM / INSTRUCTIONS]\n${effectiveSystem}`);
  else if (effectiveRole) blocks.push(`[ROLE / PERSONA]\nAct as ${effectiveRole}.`);
  if (instructions) blocks.push(`[USER REQUEST / TASK]\n${instructions}`);
  if (docsXml || context) {
    const ctx = [docsXml ? `[ATTACHED CONTEXT]\n${docsXml}` : '', context ? `[CONTEXT & BACKGROUND]\n${context}` : '']
      .filter(Boolean)
      .join('\n\n');
    blocks.push(ctx);
  }
  if (constraints) blocks.push(`[CONSTRAINTS & FORMATTING]\n${constraints}`);
  if (tone) blocks.push(`[TONE & STYLE]\nAdopt a ${tone} tone.`);
  if (examplesXml) blocks.push(`[FEW-SHOT EXAMPLES]\n${examplesXml}`);
  if (outputFormat) blocks.push(`<output_json_schema>\n${outputFormat}\n</output_json_schema>`);
  if (chainBlock) blocks.push(`[WORKFLOW CHAIN]\n${chainBlock}`);
  return blocks.join('\n\n').trim();
}

/**
 * Calculates per-section token estimates and budget percentages for the stacked token bar.
 */
export function estimateTokenBreakdown(stateOrParts = {}, values = {}) {
  const isAlreadyParts =
    stateOrParts &&
    typeof stateOrParts === 'object' &&
    Array.isArray(stateOrParts.examples) &&
    Array.isArray(stateOrParts.documents);

  const parts = isAlreadyParts ? stateOrParts : extractPromptParts(stateOrParts, values);

  const rawSections = [
    { key: 'system', label: 'System', text: [parts.role, parts.system].filter(Boolean).join('\n') },
    { key: 'instructions', label: 'Instructions', text: parts.instructions || '' },
    { key: 'context', label: 'Context', text: parts.context || '' },
    {
      key: 'constraints',
      label: 'Constraints',
      text: [parts.constraints, parts.tone, parts.outputFormat].filter(Boolean).join('\n'),
    },
    {
      key: 'examples',
      label: 'Examples',
      text: (parts.examples || []).map((ex) => `${ex.input}\n${ex.output}`).join('\n'),
    },
    {
      key: 'attachments',
      label: 'Attachments',
      text: (parts.documents || []).map((d) => `${d.name}\n${d.content}`).join('\n'),
    },
  ];

  const counted = rawSections.map((sec) => ({
    key: sec.key,
    label: sec.label,
    tokens: sec.text && sec.text.trim() ? estimateTokens(sec.text) : 0,
  }));

  const total = counted.reduce((sum, s) => sum + s.tokens, 0);
  const sections = counted.map((s) => ({
    ...s,
    pct: total > 0 ? Math.round((s.tokens / total) * 100) : 0,
  }));

  return { total, sections };
}

/**
 * Compiles the complete, ready-to-paste prompt from either Guided Mode or Pro Mode,
 * substituting {{variable}} placeholders with live values (preserving empty {{variable}}),
 * including attached document blocks and any multi-step chain definitions,
 * and formatting into the selected offline dialect (defaults to "standard").
 */
export function compileFinalPrompt(state = {}, values = {}, dialect = 'standard') {
  const resolvedValues = values && Object.keys(values).length > 0
    ? values
    : (state.variableValues || {});

  if (dialect && dialect !== 'standard') {
    const parts = extractPromptParts(state, resolvedValues);
    return formatPromptDialect(parts, dialect);
  }

  const base = assemblePrompt(state, resolvedValues);

  let chainText = '';
  if (Array.isArray(state.chainSteps) && state.chainSteps.length > 0) {
    const steps = state.chainSteps
      .filter((step) => step.prompt && step.prompt.trim())
      .map((step, i) => `<step index="${i + 1}" name="${escapeXmlAttr(step.name || `Step ${i + 1}`)}">\n${step.prompt}\n</step>`)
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
    const encoded = btoa(encodeURIComponent(jsonStr));
    return `#state=${encoded}`;
  } catch (err) {
    console.error('Failed to pack prompt state to URL:', err);
    return '';
  }
}

const MAX_STATE_HASH_CHARS = 100_000;
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Unpacks and validates prompt state from a shareable URL hash.
 */
export function unpackPromptStateFromUrl(hashString) {
  try {
    if (typeof hashString !== 'string' || !hashString.includes('#state=')) return null;
    const raw = hashString.split('#state=')[1]?.split('&')[0];
    if (!raw || raw.length > MAX_STATE_HASH_CHARS) return null;
    const decoded = decodeURIComponent(atob(raw));
    const parsed = JSON.parse(decoded);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

    const out = {};
    if (typeof parsed.title === 'string') out.title = parsed.title.slice(0, 200);
    if (typeof parsed.targetModel === 'string') out.targetModel = parsed.targetModel.slice(0, 120);
    if (typeof parsed.systemPrompt === 'string') out.systemPrompt = parsed.systemPrompt.slice(0, 15_000);
    if (typeof parsed.userPrompt === 'string') out.userPrompt = parsed.userPrompt.slice(0, 15_000);
    if (typeof parsed.role === 'string') out.role = parsed.role.slice(0, LIMITS.role);
    if (typeof parsed.goal === 'string') out.goal = parsed.goal.slice(0, LIMITS.goal);
    if (typeof parsed.context === 'string') out.context = parsed.context.slice(0, LIMITS.context);
    if (typeof parsed.constraints === 'string') out.constraints = parsed.constraints.slice(0, LIMITS.constraints);
    if (typeof parsed.tone === 'string') out.tone = parsed.tone.slice(0, LIMITS.tone);
    if (typeof parsed.temperature === 'number' && Number.isFinite(parsed.temperature)) {
      out.temperature = Math.min(2, Math.max(0, parsed.temperature));
    }
    if (typeof parsed.topP === 'number' && Number.isFinite(parsed.topP)) {
      out.topP = Math.min(1, Math.max(0, parsed.topP));
    }
    if (Array.isArray(parsed.fewShotExamples)) {
      out.fewShotExamples = parsed.fewShotExamples.slice(0, 20);
    }
    if (
      parsed.jsonSchema === null ||
      typeof parsed.jsonSchema === 'string' ||
      (typeof parsed.jsonSchema === 'object' && !Array.isArray(parsed.jsonSchema))
    ) {
      out.jsonSchema = parsed.jsonSchema;
    }

    const values = {};
    if (parsed.values && typeof parsed.values === 'object' && !Array.isArray(parsed.values)) {
      for (const [key, val] of Object.entries(parsed.values)) {
        if (!BLOCKED_KEYS.has(key) && (typeof val === 'string' || typeof val === 'number')) {
          values[key] = String(val).slice(0, 15_000);
        }
      }
    }
    out.values = values;

    return out;
  } catch (err) {
    console.error('Failed to unpack state from URL:', err);
    return null;
  }
}

/**
 * Generates safely escaped, ready-to-run SDK snippets in TypeScript, Python, and cURL.
 */
export function generateCodeSnippets({
  promptText = '',
  systemPrompt = '',
  targetModel = 'gemini-3.8-flash',
  temperature = 0.7,
  topP = 0.95,
  jsonSchema = null,
}) {
  const safePrompt = typeof promptText === 'string' ? promptText : '';
  const safeSystem = typeof systemPrompt === 'string' ? systemPrompt : '';
  const modelInput = typeof targetModel === 'string' ? targetModel.trim() : '';
  const isOpenAI = modelInput.includes('gpt');

  const safeModelPattern = isOpenAI ? /^[a-zA-Z0-9._:-]{1,100}$/ : /^[a-zA-Z0-9._-]{1,80}$/;
  const safeModel =
    safeModelPattern.test(modelInput) && !modelInput.includes('..')
      ? modelInput
      : (isOpenAI ? 'gpt-4o' : 'gemini-3.8-flash');

  const safeTemp = parseFiniteClamped(temperature, 0.7, 0, 2);
  const safeTopP = parseFiniteClamped(topP, 0.95, 0, 1);

  let parsedSchema = null;
  if (jsonSchema && typeof jsonSchema === 'object') {
    parsedSchema = jsonSchema;
  } else if (typeof jsonSchema === 'string' && jsonSchema.trim()) {
    try {
      const candidate = JSON.parse(jsonSchema);
      if (candidate && typeof candidate === 'object') parsedSchema = candidate;
    } catch {
      parsedSchema = null;
    }
  }

  const openAIPayload = {
    model: safeModel,
    temperature: safeTemp,
    top_p: safeTopP,
    messages: [
      ...(safeSystem ? [{ role: 'system', content: safeSystem }] : []),
      { role: 'user', content: safePrompt },
    ],
    ...(parsedSchema ? { response_format: { type: 'json_object' } } : {}),
  };

  const geminiPayload = {
    contents: [{ role: 'user', parts: [{ text: safePrompt }] }],
    ...(safeSystem ? { systemInstruction: { parts: [{ text: safeSystem }] } } : {}),
    generationConfig: {
      temperature: safeTemp,
      topP: safeTopP,
      ...(parsedSchema
        ? { responseMimeType: 'application/json', responseSchema: parsedSchema }
        : {}),
    },
  };

  // cURL snippet (POSIX single-quoted to prevent shell expansion & apostrophe breakage)
  const curlSnippet = isOpenAI
    ? `curl https://api.openai.com/v1/chat/completions \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer $OPENAI_API_KEY" \\\n  -d ${shellQuote(JSON.stringify(openAIPayload, null, 2))}`
    : `curl ${shellQuote(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`)} \\\n  -H "Content-Type: application/json" \\\n  -H "x-goog-api-key: $GEMINI_API_KEY" \\\n  -d ${shellQuote(JSON.stringify(geminiPayload, null, 2))}`;

  // TypeScript snippet
  const openAITsMessages = [
    ...(safeSystem ? [`      { role: 'system', content: ${JSON.stringify(safeSystem)} },`] : []),
    `      { role: 'user', content: ${JSON.stringify(safePrompt)} },`,
  ].join('\n');

  const openAITsFormat = parsedSchema
    ? `\n    response_format: { type: 'json_object' },`
    : '';

  const geminiTsExtras = [
    safeSystem ? `      systemInstruction: ${JSON.stringify(safeSystem)},` : '',
    parsedSchema
      ? `      responseMimeType: 'application/json',\n      responseSchema: ${JSON.stringify(parsedSchema, null, 6)},`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const tsSnippet = isOpenAI
    ? `import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

async function runPrompt() {
  const completion = await openai.chat.completions.create({
    model: ${JSON.stringify(safeModel)},
    temperature: ${safeTemp},
    top_p: ${safeTopP},
    messages: [
${openAITsMessages}
    ],${openAITsFormat}
  });

  console.log(completion.choices[0].message.content);
}

runPrompt();`
    : `import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

async function runPrompt() {
  const response = await ai.models.generateContent({
    model: ${JSON.stringify(safeModel)},
    contents: ${JSON.stringify(safePrompt)},
    config: {
      temperature: ${safeTemp},
      topP: ${safeTopP},${geminiTsExtras ? `\n${geminiTsExtras}` : ''}
    }
  });

  console.log(response.text);
}

runPrompt();`;

  // Python snippet (uses json.loads for schemas so JSON true/false/null stays valid Python)
  const openAIPyMessages = [
    ...(safeSystem ? [`        {"role": "system", "content": ${JSON.stringify(safeSystem)}},`] : []),
    `        {"role": "user", "content": ${JSON.stringify(safePrompt)}},`,
  ].join('\n');

  const openAIPyFormat = parsedSchema
    ? `\n    response_format={"type": "json_object"},`
    : '';

  const geminiPyJsonImport = parsedSchema ? 'import json\n' : '';
  const geminiPyExtras = [
    safeSystem ? `        system_instruction=${JSON.stringify(safeSystem)},` : '',
    parsedSchema
      ? `        response_mime_type="application/json",\n        response_schema=json.loads(${JSON.stringify(JSON.stringify(parsedSchema))}),`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const pythonSnippet = isOpenAI
    ? `import os
from openai import OpenAI

client = OpenAI(api_key=os.environ.get("OPENAI_API_KEY"))

response = client.chat.completions.create(
    model=${JSON.stringify(safeModel)},
    temperature=${safeTemp},
    top_p=${safeTopP},
    messages=[
${openAIPyMessages}
    ],${openAIPyFormat}
)

print(response.choices[0].message.content)`
    : `${geminiPyJsonImport}from google import genai
from google.genai import types
import os

client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY"))

response = client.models.generate_content(
    model=${JSON.stringify(safeModel)},
    contents=${JSON.stringify(safePrompt)},
    config=types.GenerateContentConfig(
        temperature=${safeTemp},
        top_p=${safeTopP},${geminiPyExtras ? `\n${geminiPyExtras}` : ''}
    ),
)

print(response.text)`;

  return {
    curl: curlSnippet,
    typescript: tsSnippet,
    python: pythonSnippet,
  };
}