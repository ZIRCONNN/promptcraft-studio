import { describe, it, expect } from 'vitest';
import {
  detectVariables,
  renderVariables,
  estimateTokens,
  calculateCost,
  lintPromptGuardrails,
  assemblePrompt,
  sanitizePrompt,
  packPromptStateToUrl,
  unpackPromptStateFromUrl,
  generateCodeSnippets,
  mapTemplateModel,
} from '../promptUtils';

describe('promptUtils', () => {
  describe('detectVariables & renderVariables', () => {
    it('detects single and multiple {{variable}} patterns', () => {
      const text = 'Hello {{name}}, welcome to {{city}}! Your role is {{role}}.';
      const vars = detectVariables(text);
      expect(vars).toEqual(['name', 'city', 'role']);
    });

    it('handles multiple input strings and deduplicates variables', () => {
      const vars = detectVariables('{{user}} query', 'User {{user}} in {{org}}', '{{role}}');
      expect(vars).toEqual(['user', 'org', 'role']);
    });

    it('renders variables correctly with provided values', () => {
      const text = 'Hello {{name}}, you have {{count}} tasks.';
      const rendered = renderVariables(text, { name: 'Alice', count: 5 });
      expect(rendered).toBe('Hello Alice, you have 5 tasks.');
    });

    it('leaves missing variables intact', () => {
      const text = 'Hello {{name}}, role: {{role}}.';
      const rendered = renderVariables(text, { name: 'Bob' });
      expect(rendered).toBe('Hello Bob, role: {{role}}.');
    });
  });

  describe('estimateTokens & calculateCost', () => {
    it('estimates zero tokens for empty or whitespace text', () => {
      expect(estimateTokens('')).toBe(0);
      expect(estimateTokens('   ')).toBe(0);
    });

    it('estimates tokens reasonably for English text', () => {
      const sample = 'Analyze the following dataset and return a structured summary in JSON.';
      const count = estimateTokens(sample);
      expect(count).toBeGreaterThan(5);
      expect(count).toBeLessThan(30);
    });

    it('calculates cost accurately based on model pricing matrix', () => {
      // gemini-3.8-flash: 0.075 / 1M input, 0.30 / 1M output
      const cost = calculateCost('gemini-3.8-flash', 1_000_000, 1_000_000);
      expect(cost.inputCost).toBeCloseTo(0.075);
      expect(cost.outputCost).toBeCloseTo(0.30);
      expect(cost.total).toBeCloseTo(0.375);
    });
  });

  describe('lintPromptGuardrails', () => {
    it('warns when XML structural delimiters are missing on long prompts', () => {
      const longPrompt = {
        role: 'Assistant',
        goal: 'Please write a very long essay about quantum computing without any structured containment delimiters or tags or clear separation between context and instructions.',
      };
      const result = lintPromptGuardrails(longPrompt);
      expect(result.issues.some((i) => i.id === 'missing-delimiters')).toBe(true);
    });

    it('flags prompt injection risk when variable is directly concatenated with instructions', () => {
      const risky = {
        systemPrompt: 'System instructions: analyze {{user_text}}',
        userPrompt: '',
      };
      const result = lintPromptGuardrails(risky);
      expect(result.issues.some((i) => i.id.startsWith('injection-risk'))).toBe(true);
      expect(result.passed).toBe(false);
    });

    it('passes and gives high score to a well-structured prompt with XML and negative constraints', () => {
      const safePrompt = {
        systemPrompt: '<instructions>\nAct as Senior Architect.\nDo not assume missing parameters.\nOutput in JSON schema.\n</instructions>',
        userPrompt: '<context>\n{{project_name}}\n</context>',
        constraints: 'Do not use markdown. Avoid verbose preambles. Output JSON format.',
      };
      const result = lintPromptGuardrails(safePrompt);
      expect(result.score).toBeGreaterThanOrEqual(80);
      expect(result.passed).toBe(true);
    });
  });

  describe('assemblePrompt & sanitizePrompt', () => {
    it('assembles Midjourney prompts into single-line format', () => {
      const s = {
        targetModel: 'Midjourney',
        goal: 'cyberpunk street scene',
        context: 'neon reflections in rain',
        constraints: 'photorealistic 8k',
      };
      const assembled = assemblePrompt(s);
      expect(assembled).toContain('/imagine prompt: cyberpunk street scene neon reflections in rain photorealistic 8k --ar 16:9 --v 6.0');
    });

    it('assembles structured Claude prompts with system prefix', () => {
      const s = {
        targetModel: 'Claude',
        role: 'Data Analyst',
        goal: 'Summarize quarterly metrics',
      };
      const assembled = assemblePrompt(s);
      expect(assembled).toContain('<system_instructions>');
      expect(assembled).toContain('[ROLE / PERSONA]\nAct as Data Analyst.');
      expect(assembled).toContain('[GOAL / OBJECTIVE]\nSummarize quarterly metrics');
    });

    it('sanitizes malformed prompt objects into clean defaults', () => {
      const sanitized = sanitizePrompt({ title: 123, qualityScore: '99' });
      expect(sanitized.title).toBe('Untitled Prompt');
      expect(sanitized.qualityScore).toBe(99);
      expect(sanitized.targetModel).toBe('gemini-3.8-flash');
      expect(sanitized.createdAt).toBeDefined();
    });
  });

  describe('URL state packing & unpacking', () => {
    it('packs and unpacks state symmetrically', () => {
      const state = {
        title: 'API Optimizer',
        systemPrompt: 'Be concise.',
        userPrompt: 'Optimize {{endpoint}}',
        targetModel: 'gpt-4o',
        temperature: 0.5,
      };
      const values = { endpoint: '/users' };

      const hash = packPromptStateToUrl(state, values);
      expect(hash.startsWith('#state=')).toBe(true);

      const unpacked = unpackPromptStateFromUrl(hash);
      expect(unpacked.title).toBe(state.title);
      expect(unpacked.systemPrompt).toBe(state.systemPrompt);
      expect(unpacked.targetModel).toBe(state.targetModel);
      expect(unpacked.values.endpoint).toBe('/users');
    });
  });

  describe('mapTemplateModel', () => {
    it('maps ChatGPT to gpt-4o when openai BYOK key is provided, else retains current', () => {
      expect(mapTemplateModel('ChatGPT', 'gemini-3.8-flash', { openai: 'sk-test' })).toBe('gpt-4o');
      expect(mapTemplateModel('ChatGPT', 'gemini-3.8-flash', {})).toBe('gemini-3.8-flash');
    });

    it('maps Claude to claude-3-5-sonnet when anthropic key is provided, else retains current', () => {
      expect(mapTemplateModel('Claude', 'gemini-3.8-flash', { anthropic: 'sk-ant-test' })).toBe('claude-3-5-sonnet');
      expect(mapTemplateModel('Claude', 'gemini-3.8-flash', {})).toBe('gemini-3.8-flash');
    });

    it('maps Gemini to active model or gemini-3.5-flash-lite fallback', () => {
      expect(mapTemplateModel('Gemini', 'gemini-3.8-flash', {})).toBe('gemini-3.8-flash');
      expect(mapTemplateModel('Gemini', 'gpt-4o', {})).toBe('gemini-3.5-flash-lite');
    });

    it('leaves Midjourney mapped to the current text model', () => {
      expect(mapTemplateModel('Midjourney', 'gemini-3.8-flash', {})).toBe('gemini-3.8-flash');
    });
  });

  describe('generateCodeSnippets', () => {
    it('generates python, typescript, and curl code snippets', () => {
      const snippets = generateCodeSnippets({
        promptText: 'Explain gradient descent.',
        systemPrompt: 'You are a math tutor.',
        targetModel: 'gemini-3.8-flash',
        temperature: 0.2,
      });

      expect(snippets.curl).toContain('curl');
      expect(snippets.python).toContain('genai.Client');
      expect(snippets.typescript).toContain('GoogleGenAI');
    });
  });
});
