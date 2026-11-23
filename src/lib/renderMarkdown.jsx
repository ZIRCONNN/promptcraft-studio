import React from 'react';

/**
 * Lightweight, zero-dependency Markdown renderer for LLM outputs.
 * Parses headers, bold, italics, inline code, code blocks with syntax styling,
 * blockquotes, and unordered/ordered lists.
 */
export function renderMarkdown(content) {
  if (typeof content !== 'string' || !content) return null;

  const lines = content.split('\n');
  const elements = [];
  let inCodeBlock = false;
  let codeBlockLang = '';
  let codeBlockBuffer = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Code block toggle ```
    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        // End of code block
        elements.push(
          <div key={`codeblock-${i}`} className="my-2.5 rounded-lg overflow-hidden border border-slate-700/60 bg-slate-950">
            {codeBlockLang && (
              <div className="px-3 py-1 bg-slate-900 border-b border-slate-800 text-[10px] font-mono text-slate-400 uppercase">
                {codeBlockLang}
              </div>
            )}
            <pre className="p-3 text-xs font-mono text-slate-100 overflow-x-auto leading-relaxed">
              <code>{codeBlockBuffer.join('\n')}</code>
            </pre>
          </div>
        );
        inCodeBlock = false;
        codeBlockLang = '';
        codeBlockBuffer = [];
      } else {
        // Start of code block
        inCodeBlock = true;
        codeBlockLang = line.trim().slice(3).trim();
        codeBlockBuffer = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockBuffer.push(line);
      continue;
    }

    // Headers
    if (line.startsWith('# ')) {
      elements.push(
        <h1 key={`h1-${i}`} className="text-base font-bold text-slate-900 dark:text-slate-100 mt-3 mb-1.5 border-b border-slate-200 dark:border-slate-800 pb-1">
          {formatInline(line.slice(2))}
        </h1>
      );
    } else if (line.startsWith('## ')) {
      elements.push(
        <h2 key={`h2-${i}`} className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-2.5 mb-1">
          {formatInline(line.slice(3))}
        </h2>
      );
    } else if (line.startsWith('### ')) {
      elements.push(
        <h3 key={`h3-${i}`} className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-2 mb-1">
          {formatInline(line.slice(4))}
        </h3>
      );
    } else if (line.startsWith('> ')) {
      // Blockquote
      elements.push(
        <blockquote key={`quote-${i}`} className="border-l-3 border-indigo-500 pl-3 my-1.5 italic text-slate-600 dark:text-slate-400 text-xs">
          {formatInline(line.slice(2))}
        </blockquote>
      );
    } else if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      // Unordered list item
      elements.push(
        <div key={`li-${i}`} className="flex items-start gap-2 my-0.5 pl-2 text-xs text-slate-800 dark:text-slate-200">
          <span className="text-indigo-500 mt-1">•</span>
          <span className="flex-1">{formatInline(line.trim().slice(2))}</span>
        </div>
      );
    } else if (/^\d+\.\s/.test(line.trim())) {
      // Ordered list item
      const match = line.trim().match(/^(\d+)\.\s(.*)/);
      elements.push(
        <div key={`oli-${i}`} className="flex items-start gap-2 my-0.5 pl-2 text-xs text-slate-800 dark:text-slate-200">
          <span className="font-mono text-indigo-500 text-[11px] mt-0.5">{match[1]}.</span>
          <span className="flex-1">{formatInline(match[2])}</span>
        </div>
      );
    } else if (!line.trim()) {
      // Blank line
      elements.push(<div key={`blank-${i}`} className="h-1.5" />);
    } else {
      // Standard paragraph
      elements.push(
        <p key={`p-${i}`} className="my-1 text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
          {formatInline(line)}
        </p>
      );
    }
  }

  // Handle open code block at EOF if any
  if (inCodeBlock && codeBlockBuffer.length > 0) {
    elements.push(
      <div key="codeblock-eof" className="my-2.5 rounded-lg overflow-hidden border border-slate-700/60 bg-slate-950">
        <pre className="p-3 text-xs font-mono text-slate-100 overflow-x-auto">
          <code>{codeBlockBuffer.join('\n')}</code>
        </pre>
      </div>
    );
  }

  return <div className="space-y-0.5">{elements}</div>;
}

/**
 * Handles bold **text**, italics *text*, and inline `code`
 */
function formatInline(text) {
  if (!text) return text;

  // Split by inline code `...`
  const codeParts = text.split(/(`[^`]+`)/g);

  return codeParts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="font-mono text-[11px] px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-indigo-600 dark:text-indigo-300">
          {part.slice(1, -1)}
        </code>
      );
    }

    // Bold **text**
    const boldParts = part.split(/(\*\*[^*]+\*\*)/g);
    return boldParts.map((bPart, bIdx) => {
      if (bPart.startsWith('**') && bPart.endsWith('**')) {
        return <strong key={`${idx}-${bIdx}`} className="font-bold">{bPart.slice(2, -2)}</strong>;
      }
      return bPart;
    });
  });
}
