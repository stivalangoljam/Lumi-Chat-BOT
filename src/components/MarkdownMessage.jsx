import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

function renderInlineFormatting(text, keyPrefix) {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (token.startsWith('`') && token.endsWith('`') && token.length >= 2) {
      return (
        <code
          key={key}
          className="rounded-md bg-black/[0.06] px-1.5 py-0.5 font-mono text-[12.5px] text-[#18181B]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('**') && token.endsWith('**') && token.length >= 4) {
      return (
        <strong key={key} className="font-semibold text-[#18181B]">
          {token.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={key}>{token}</React.Fragment>;
  });
}

function CodeBlock({ language, code }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-2xl border border-black/10 bg-[#18181B] text-[#F4F5F7]">
      <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-1.5 text-[11px] text-white/60">
        <span className="font-mono uppercase tracking-wider">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-white/75 transition hover:bg-white/10 hover:text-white active:scale-[0.98]"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[12.5px] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default function MarkdownMessage({ content }) {
  if (!content) return null;

  // Split by fenced code blocks ```lang ... ```
  const segments = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="space-y-2 text-[14.5px] leading-relaxed text-[#18181B]">
      {segments.map((segment, segIdx) => {
        if (segment.startsWith('```') && segment.endsWith('```')) {
          const inner = segment.slice(3, -3);
          const firstNewline = inner.indexOf('\n');
          const language =
            firstNewline !== -1 ? inner.slice(0, firstNewline).trim() : '';
          const code =
            firstNewline !== -1 ? inner.slice(firstNewline + 1) : inner;
          return <CodeBlock key={`code-${segIdx}`} language={language} code={code} />;
        }

        const blocks = segment.split(/\n{2,}/).filter((b) => b.trim().length > 0);
        return blocks.map((block, blockIdx) => {
          const lines = block.split('\n');
          const isBulletList = lines.every((l) => /^\s*[-*•]\s+/.test(l));
          if (isBulletList) {
            return (
              <ul
                key={`ul-${segIdx}-${blockIdx}`}
                className="list-disc space-y-1 pl-5"
              >
                {lines.map((line, lineIdx) => (
                  <li key={lineIdx}>
                    {renderInlineFormatting(
                      line.replace(/^\s*[-*•]\s+/, ''),
                      `${segIdx}-${blockIdx}-${lineIdx}`
                    )}
                  </li>
                ))}
              </ul>
            );
          }

          return (
            <p key={`p-${segIdx}-${blockIdx}`} className="whitespace-pre-wrap">
              {renderInlineFormatting(block, `${segIdx}-${blockIdx}`)}
            </p>
          );
        });
      })}
    </div>
  );
}