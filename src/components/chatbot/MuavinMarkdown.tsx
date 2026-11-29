import React from 'react';
import { Link } from 'react-router-dom';

function sanitizeLinkHref(rawHref: string): {
  safeHref: string | null;
  kind: 'external' | 'mailto' | 'api' | 'route' | 'invalid';
} {
  const trimmed = rawHref.trim();
  if (!trimmed) return { safeHref: null, kind: 'invalid' };

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    if (trimmed.startsWith('/admin')) {
      return { safeHref: null, kind: 'invalid' };
    }
    if (trimmed.startsWith('/api/')) {
      return { safeHref: trimmed, kind: 'api' };
    }
    return { safeHref: trimmed, kind: 'route' };
  }

  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(trimmed)) {
    return { safeHref: trimmed, kind: 'mailto' };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { safeHref: parsed.toString(), kind: 'external' };
    }
  } catch {
    return { safeHref: null, kind: 'invalid' };
  }

  return { safeHref: null, kind: 'invalid' };
}

function renderSafeLink(
  href: string,
  labelNode: React.ReactNode,
  key: string,
): React.ReactNode {
  const { safeHref, kind } = sanitizeLinkHref(href);
  const linkClass =
    'font-medium text-[var(--accent-ink)] underline decoration-[var(--accent-ink)]/45 underline-offset-2 hover:decoration-[var(--accent-ink)] transition-colors break-words';

  if (!safeHref || kind === 'invalid') {
    return <React.Fragment key={key}>{labelNode}</React.Fragment>;
  }

  if (kind === 'route') {
    return (
      <Link key={key} to={safeHref} className={linkClass}>
        {labelNode}
      </Link>
    );
  }

  if (kind === 'mailto' || kind === 'api') {
    return (
      <a key={key} href={safeHref} className={linkClass}>
        {labelNode}
      </a>
    );
  }

  return (
    <a
      key={key}
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      className={linkClass}
    >
      {labelNode}
    </a>
  );
}

const INLINE_TOKEN_RE =
  /(\[([^\]\n]+)\]\(([^)\s]+)\)|`([^`\n]+)`|\*\*\*([^*\n]+?)\*\*\*|\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|(?<!\S)\*([^*\s](?:[^*\n]*?[^*\s])?)\*(?!\w)|(https?:\/\/[^\s<>()]+))/g;

function renderInlineMarkdown(text: string, keyPrefix: string, depth = 0): React.ReactNode[] {
  if (!text) return [];
  if (depth > 4) return [text];

  const nodes: React.ReactNode[] = [];
  const regex = new RegExp(INLINE_TOKEN_RE.source, 'g');
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-${tokenIdx++}`;

    if (match[2] !== undefined && match[3] !== undefined) {
      // [label](url)
      const labelContent = renderInlineMarkdown(match[2], `${key}-lbl`, depth + 1);
      nodes.push(renderSafeLink(match[3], labelContent, key));
    } else if (match[4] !== undefined) {
      // `inline code`
      nodes.push(
        <code
          key={key}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-base)] px-1 py-0.5 font-mono text-[11px] text-[var(--accent-ink)]"
        >
          {match[4]}
        </code>,
      );
    } else if (match[5] !== undefined) {
      // ***bold italic***
      nodes.push(
        <strong key={key} className="font-semibold text-[var(--text-primary)]">
          <em>{renderInlineMarkdown(match[5], `${key}-bi`, depth + 1)}</em>
        </strong>,
      );
    } else if (match[6] !== undefined || match[7] !== undefined) {
      // **bold** or __bold__
      const inner = match[6] ?? match[7] ?? '';
      nodes.push(
        <strong key={key} className="font-semibold text-[var(--text-primary)]">
          {renderInlineMarkdown(inner, `${key}-b`, depth + 1)}
        </strong>,
      );
    } else if (match[8] !== undefined) {
      // *italic*
      nodes.push(
        <em key={key} className="italic">
          {renderInlineMarkdown(match[8], `${key}-i`, depth + 1)}
        </em>,
      );
    } else if (match[9] !== undefined) {
      // Bare URL
      let rawUrl = match[9];
      let trailing = '';
      while (/[.,;:!?)]$/.test(rawUrl)) {
        trailing = rawUrl.slice(-1) + trailing;
        rawUrl = rawUrl.slice(0, -1);
      }
      nodes.push(renderSafeLink(rawUrl, rawUrl, key));
      if (trailing) {
        nodes.push(trailing);
      }
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

type MarkdownBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; lines: string[] }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'code'; code: string }
  | { type: 'hr' };

function parseMarkdownBlocks(raw: string): MarkdownBlock[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Heading (# to ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+?)(?:\s+#+)?$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    // Unordered list (-, *, •)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const current = lines[i].trim();
        const itemMatch = current.match(/^[-*•]\s+(.+)$/);
        if (!itemMatch) break;
        items.push(itemMatch[1].trim());
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list (1., 2.)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const current = lines[i].trim();
        const itemMatch = current.match(/^\d+[.)]\s+(.+)$/);
        if (!itemMatch) break;
        items.push(itemMatch[1].trim());
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (stop before blank line, heading, list, code fence, hr)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const currentRaw = lines[i];
      const current = currentRaw.trim();
      if (
        !current ||
        current.startsWith('```') ||
        /^([-*_])\1{2,}$/.test(current) ||
        /^(#{1,4})\s+/.test(current) ||
        /^[-*•]\s+/.test(current) ||
        /^\d+[.)]\s+/.test(current)
      ) {
        break;
      }
      paraLines.push(currentRaw.trimEnd());
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', lines: paraLines });
    }
  }

  return blocks;
}

export function MuavinMarkdown({ content }: { content: string }) {
  const blocks = parseMarkdownBlocks(content);

  return (
    <div className="space-y-2 break-words text-xs leading-relaxed text-[var(--text-primary)]">
      {blocks.map((block, idx) => {
        const key = `blk-${idx}`;

        if (block.type === 'hr') {
          return <hr key={key} className="my-1.5 border-[var(--border-subtle)]" />;
        }

        if (block.type === 'code') {
          return (
            <pre
              key={key}
              className="overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-base)] p-2 font-mono text-[11px] text-[var(--text-primary)]"
            >
              <code>{block.code}</code>
            </pre>
          );
        }

        if (block.type === 'heading') {
          const sizeClass =
            block.level <= 2
              ? 'font-display text-[13px] font-semibold text-[var(--text-primary)]'
              : 'font-display text-xs font-semibold text-[var(--accent-ink)]';
          return (
            <h3 key={key} className={`${sizeClass} pt-0.5 first:pt-0`}>
              {renderInlineMarkdown(block.text, `${key}-h`)}
            </h3>
          );
        }

        if (block.type === 'ul') {
          return (
            <ul key={key} className="list-disc space-y-1 pl-4 marker:text-[var(--accent-ink)]">
              {block.items.map((item, itemIdx) => (
                <li key={`${key}-li-${itemIdx}`}>
                  {renderInlineMarkdown(item, `${key}-li-${itemIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol key={key} className="list-decimal space-y-1 pl-4 marker:text-[var(--accent-ink)]">
              {block.items.map((item, itemIdx) => (
                <li key={`${key}-li-${itemIdx}`}>
                  {renderInlineMarkdown(item, `${key}-li-${itemIdx}`)}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={key}>
            {block.lines.map((line, lineIdx) => (
              <React.Fragment key={`${key}-ln-${lineIdx}`}>
                {lineIdx > 0 && <br />}
                {renderInlineMarkdown(line, `${key}-ln-${lineIdx}`)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
