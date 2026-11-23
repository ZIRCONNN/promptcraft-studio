// Client-side API caller supporting SSE token streaming, BYOK direct endpoints,
// and seamless fallback to the hosted /api/gemini proxy.

const ENDPOINT = '/api/gemini';
const RETRYABLE = new Set([429, 502, 503, 504]);
const MAX_ATTEMPTS = 2;
const CODE_KEY = 'promptcraft_access_code';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true }
    );
  });

export function getAccessCode() {
  try {
    return sessionStorage.getItem(CODE_KEY) || localStorage.getItem(CODE_KEY) || '';
  } catch {
    return '';
  }
}

export function setAccessCode(code) {
  try {
    sessionStorage.setItem(CODE_KEY, code);
    localStorage.setItem(CODE_KEY, code);
  } catch {
    // storage blocked
  }
}

export function getByokKeys() {
  try {
    const raw = localStorage.getItem('promptcraft_byok');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/**
 * Parses Server-Sent Events (SSE) stream chunks and invokes onChunk for each text delta.
 */
async function consumeSseStream(response, onChunk, signal) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  try {
    while (true) {
      if (signal?.aborted) {
        reader.cancel();
        break;
      }
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      // Keep last partial line in buffer
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(':')) continue;

        if (trimmed.startsWith('data: ')) {
          const dataStr = trimmed.slice(6);
          if (dataStr === '[DONE]') break;

          try {
            const parsed = JSON.parse(dataStr);
            // Handle fallback model metadata event from server
            if (parsed?.fallbackModel) {
              if (onChunk) {
                onChunk('', fullText, {
                  fallbackModel: parsed.fallbackModel,
                  originalModel: parsed.originalModel,
                });
              }
              continue;
            }

            let chunkText = '';
            if (typeof parsed.text === 'string') {
              chunkText = parsed.text;
            } else if (parsed?.choices?.[0]?.delta?.content) {
              chunkText = parsed.choices[0].delta.content;
            } else if (parsed?.candidates?.[0]?.content?.parts?.[0]?.text) {
              chunkText = parsed.candidates[0].content.parts[0].text;
            } else if (parsed?.delta?.text) {
              chunkText = parsed.delta.text;
            }

            if (chunkText) {
              fullText += chunkText;
              if (onChunk) onChunk(chunkText, fullText);
            }
          } catch {
            // Partial JSON, ignore
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  return fullText;
}

/**
 * Primary dispatch function:
 * Routes all provider requests (Gemini, OpenAI, Anthropic) through the backend proxy (/api/gemini)
 * attaching any client-side BYOK key in the x-byok-key header.
 */
export async function callGemini({
  mode = 'run',
  userQuery,
  model = 'gemini-3.8-flash',
  signal,
  onChunk,
}) {
  const byok = getByokKeys();
  const shouldStream = mode === 'run' && typeof onChunk === 'function';
  let delay = 1000;

  // Determine provider and relevant BYOK key
  let provider = 'gemini';
  let byokKey = byok.gemini || '';

  if (model.includes('gpt')) {
    provider = 'openai';
    byokKey = byok.openai || '';
  } else if (model.includes('claude')) {
    provider = 'anthropic';
    byokKey = byok.anthropic || '';
  }

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const headers = {
        'Content-Type': 'application/json',
      };
      const accessCode = getAccessCode();
      if (accessCode) {
        headers['x-access-code'] = accessCode;
      }
      if (byokKey) {
        headers['x-byok-key'] = byokKey;
      }

      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode,
          userQuery,
          stream: shouldStream,
          model,
          provider,
        }),
        signal,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new ApiError(
          typeof data.error === 'string' ? data.error : 'Request failed.',
          res.status
        );
      }

      // If streaming response (Content-Type: text/event-stream)
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/event-stream') && res.body) {
        return await consumeSseStream(res, onChunk, signal);
      }

      // JSON single response
      const data = await res.json().catch(() => ({}));
      if (typeof data.text === 'string' && data.text) {
        if (onChunk) onChunk(data.text, data.text);
        return data.text;
      }

      throw new ApiError('Empty model response.', res.status);
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      const retryable = !(err instanceof ApiError) || RETRYABLE.has(err.status);
      if (!retryable || attempt === MAX_ATTEMPTS) throw err;
      await sleep(delay + Math.random() * 250, signal);
      delay *= 2;
    }
  }
}

// Clean user-friendly error formatting
export function userMessage(err) {
  if (err instanceof ApiError) {
    if (err.status === 400 || err.status === 413) return err.message;
    if (err.status === 429) return 'Rate limit reached. Enter your own BYOK key in Settings or retry shortly.';
    if (err.status === 401) return 'Access code missing or wrong. Enter it in Settings or supply a custom BYOK key.';
    if (err.status >= 500) return 'The AI upstream service is temporarily unavailable.';
    return err.message || 'The request could not be completed.';
  }
  return err?.message || 'Network error. Check your connection and retry.';
}
