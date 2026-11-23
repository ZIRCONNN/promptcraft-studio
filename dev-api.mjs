// Local development server only. Never deployed to production.
import http from 'node:http';
import fs from 'node:fs';

// Automatically load .env and .env.local if present
function loadEnv(file) {
  try {
    if (typeof process.loadEnvFile === 'function') {
      process.loadEnvFile(file);
    } else if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx > 0) {
          const key = trimmed.slice(0, eqIdx).trim();
          const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
          if (!process.env[key]) process.env[key] = val;
        }
      }
    }
  } catch {
    // Ignore file not found or load errors
  }
}

loadEnv('.env');
loadEnv('.env.local');

// Import shared LLM Proxy handler (ensures 100% backend logic parity)
import { handleLlmRequest } from './api/llmProxy.js';

console.log('GEMINI_API_KEY loaded:', Boolean(process.env.GEMINI_API_KEY));
console.log('ACCESS_CODE configured:', Boolean(process.env.ACCESS_CODE && process.env.ACCESS_CODE.trim()));

const server = http
  .createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/api/gemini') {
      res.writeHead(404).end();
      return;
    }
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const headers = {
        'content-type': 'application/json',
      };
      if (req.headers['x-access-code']) {
        headers['x-access-code'] = req.headers['x-access-code'];
      }
      if (req.headers['x-byok-key']) {
        headers['x-byok-key'] = req.headers['x-byok-key'];
      }

      const request = new Request('http://localhost/api/gemini', {
        method: 'POST',
        headers,
        body: Buffer.concat(chunks),
      });

      const response = await handleLlmRequest(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));

      if (response.body) {
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
        res.end();
      } else {
        res.end();
      }
    } catch (err) {
      console.error('dev-api error:', err?.name, err?.message);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
      }
      res.end(JSON.stringify({ error: 'Local dev server error.' }));
    }
  });

// Set timeouts to 120 seconds (120,000 ms) to support backoff retries and model fallbacks
server.timeout = 120000;
server.keepAliveTimeout = 120000;
server.headersTimeout = 125000;

server.listen(3001, () => console.log('Local API on http://localhost:3001'));
