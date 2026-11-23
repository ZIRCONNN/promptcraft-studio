import { useState, useRef, useCallback } from 'react';
import { estimateTokens, calculateCost } from '../lib/promptUtils';

export function usePromptStream({ onChunk, onFinish, onError } = {}) {
  const [isStreaming, setIsStreaming] = useState(false);
  const [output, setOutput] = useState('');
  const [error, setError] = useState(null);
  const [telemetry, setTelemetry] = useState({
    durationMs: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    tokensPerSecond: 0,
    estimatedCost: '$0.0000',
    fallbackModel: null,
  });

  const abortControllerRef = useRef(null);

  const stopStream = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
  }, []);

  const startStream = useCallback(
    async ({ runFn, promptText, model = 'gemini-3.8-flash' }) => {
      stopStream();

      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsStreaming(true);
      setError(null);
      setOutput('');

      const inputTokens = estimateTokens(promptText);
      const startTime = performance.now();
      let accumulatedText = '';
      let effectiveModel = model;
      let fallbackEventReceived = null;

      try {
        await runFn({
          signal: controller.signal,
          onChunk: (chunk, _fullText, meta) => {
            if (controller.signal.aborted) return;
            if (meta?.fallbackModel) {
              fallbackEventReceived = meta.fallbackModel;
              effectiveModel = meta.fallbackModel;
            }
            if (chunk) {
              accumulatedText += chunk;
              setOutput(accumulatedText);
            }
            if (onChunk) onChunk(chunk, accumulatedText, meta);

            // Live metrics update
            const elapsedMs = Math.max(1, performance.now() - startTime);
            const outTokens = estimateTokens(accumulatedText);
            const tps = Math.round((outTokens / (elapsedMs / 1000)) * 10) / 10;
            const cost = calculateCost(effectiveModel, inputTokens, outTokens);

            setTelemetry({
              durationMs: Math.round(elapsedMs),
              inputTokens,
              outputTokens: outTokens,
              totalTokens: inputTokens + outTokens,
              tokensPerSecond: tps,
              estimatedCost: cost.formatted,
              fallbackModel: fallbackEventReceived,
            });
          },
        });

        const totalElapsedMs = Math.max(1, performance.now() - startTime);
        const finalOutTokens = estimateTokens(accumulatedText);
        const finalCost = calculateCost(effectiveModel, inputTokens, finalOutTokens);

        const finalMetrics = {
          durationMs: Math.round(totalElapsedMs),
          inputTokens,
          outputTokens: finalOutTokens,
          totalTokens: inputTokens + finalOutTokens,
          tokensPerSecond: Math.round((finalOutTokens / (totalElapsedMs / 1000)) * 10) / 10,
          estimatedCost: finalCost.formatted,
          fallbackModel: fallbackEventReceived,
        };

        setTelemetry(finalMetrics);
        setIsStreaming(false);
        abortControllerRef.current = null;

        if (onFinish) onFinish(accumulatedText, finalMetrics);
        return accumulatedText;
      } catch (err) {
        if (err?.name === 'AbortError') {
          setIsStreaming(false);
          return accumulatedText;
        }

        const msg = err?.message || 'Generation failed.';
        setError(msg);
        setIsStreaming(false);
        abortControllerRef.current = null;

        if (onError) onError(err);
        throw err;
      }
    },
    [stopStream, onChunk, onFinish, onError]
  );

  return {
    isStreaming,
    output,
    setOutput,
    error,
    telemetry,
    startStream,
    stopStream,
  };
}
