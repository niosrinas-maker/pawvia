import type { ReactNode } from "react";
import Link from "next/link";

/**
 * Pure React Markdown renderer (no raw HTML, no dangerouslySetInnerHTML).
 * Safely renders headings, paragraphs, unordered/ordered lists, bold text, and safe links.
 */
function sanitizeHref(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("/") || trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return "#";
}

function renderInline(text: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      tokens.push(
        <strong key={`b-${keyIdx++}`} className="font-bold text-chocolate">
          {token.slice(2, -2)}
        </strong>,
      );
    } else {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        const label = linkMatch[1] ?? "";
        const href = sanitizeHref(linkMatch[2] ?? "#");
        if (href.startsWith("/")) {
          tokens.push(
            <Link
              key={`l-${keyIdx++}`}
              href={href}
              className="font-bold text-blush-deep underline underline-offset-2 hover:text-chocolate"
            >
              {label}
            </Link>,
          );
        } else {
          tokens.push(
            <a
              key={`a-${keyIdx++}`}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-blush-deep underline underline-offset-2 hover:text-chocolate"
            >
              {label}
            </a>,
          );
        }
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

export function renderSafeMarkdown(markdown: string): ReactNode {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length === 0 || !listType) return;
    if (listType === "ul") {
      blocks.push(
        <ul key={`ul-${blockKey++}`} className="list-disc space-y-2 ps-5 text-chocolate-soft">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
    } else {
      blocks.push(
        <ol key={`ol-${blockKey++}`} className="list-decimal space-y-2 ps-5 text-chocolate-soft">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
    }
    listItems = [];
    listType = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    if (line.startsWith("### ")) {
      flushList();
      blocks.push(
        <h3
          key={`h3-${blockKey++}`}
          className="pt-2 font-display text-lg font-bold text-chocolate"
        >
          {renderInline(line.slice(4))}
        </h3>,
      );
    } else if (line.startsWith("## ")) {
      flushList();
      blocks.push(
        <h2
          key={`h2-${blockKey++}`}
          className="pt-3 font-display text-2xl font-bold text-chocolate"
        >
          {renderInline(line.slice(3))}
        </h2>,
      );
    } else if (line.startsWith("# ")) {
      flushList();
      blocks.push(
        <h1
          key={`h1-${blockKey++}`}
          className="font-display text-3xl font-bold text-chocolate"
        >
          {renderInline(line.slice(2))}
        </h1>,
      );
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      if (listType === "ol") flushList();
      listType = "ul";
      listItems.push(line.slice(2));
    } else if (/^\d+\.\s+/.test(line)) {
      if (listType === "ul") flushList();
      listType = "ol";
      listItems.push(line.replace(/^\d+\.\s+/, ""));
    } else {
      flushList();
      blocks.push(
        <p key={`p-${blockKey++}`} className="leading-relaxed text-chocolate-soft">
          {renderInline(line)}
        </p>,
      );
    }
  }

  flushList();
  return <div className="space-y-4 text-start">{blocks}</div>;
}
