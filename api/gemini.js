// Server-side entrypoint for Vercel Serverless Function.
// Delegates to the shared api/llmProxy.js handler for perfect parity with dev-api.mjs.
import { handleLlmRequest } from './llmProxy.js';

export async function POST(request) {
  return handleLlmRequest(request);
}
