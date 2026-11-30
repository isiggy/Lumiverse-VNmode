/**
 * Splits a message's source text into the pieces a visual novel page shows:
 * paragraphs (text between blank lines) or single lines. Markdown and HTML
 * that would break if cut in two stay in one piece: fenced code blocks,
 * tables, and HTML elements that span several lines.
 */

import type { SplitAt } from '../shared/settings';

/** A piece of a message: a half-open range of its source, without the blank lines around it. */
export interface Piece {
  start: number;
  end: number;
}

/** A page: a source range covering one or more pieces. */
export interface Page {
  start: number;
  end: number;
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const BLOCK_TAGS = 'div|details|table|thead|tbody|tr|section|article|aside|figure|ul|ol|dl|blockquote|pre|style|script|center|font|span|p|summary|svg';
const OPEN_TAG = new RegExp(`<(${BLOCK_TAGS})\\b[^>]*?(/?)>`, 'gi');
const CLOSE_TAG = new RegExp(`</(${BLOCK_TAGS})\\s*>`, 'gi');

/** How many HTML block elements a line opens minus how many it closes. */
function htmlDepthChange(line: string): number {
  let change = 0;
  for (const match of line.matchAll(OPEN_TAG)) if (match[2] !== '/') change++;
  for (const _ of line.matchAll(CLOSE_TAG)) change--;
  return change;
}

const isTableRow = (line: string) => /^\s*\|/.test(line);

export function splitPieces(source: string, splitAt: SplitAt): Piece[] {
  const pieces: Piece[] = [];
  let current: Piece | null = null;
  let fence: string | null = null;
  let html = 0;
  let previousLine = '';

  const close = () => {
    if (current) pieces.push(current);
    current = null;
  };

  let offset = 0;
  for (const line of source.split('\n')) {
    const lineStart = offset;
    const lineEnd = offset + line.length;
    offset = lineEnd + 1;
    const blank = line.trim() === '';
    const keepTogether = fence !== null || html > 0;

    if (!keepTogether) {
      if (blank) {
        close();
        previousLine = line;
        continue;
      }
      // In line mode every line is its own piece, except table rows.
      if (splitAt === 'line' && current && !(isTableRow(line) && isTableRow(previousLine))) close();
    }

    if (!current) {
      if (blank) {
        previousLine = line;
        continue;
      }
      current = { start: lineStart + (line.length - line.trimStart().length), end: lineEnd };
    }
    current.end = blank ? current.end : lineStart + line.trimEnd().length;

    const fenceMatch = FENCE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1]!;
      if (fence === null) fence = marker[0]!;
      else if (marker[0] === fence) fence = null;
    } else if (fence === null) {
      html = Math.max(0, html + htmlDepthChange(line));
    }
    previousLine = line;
  }
  close();
  return pieces;
}

/** Groups pieces into pages of `perPage` pieces. A message with no text has one empty page. */
export function paginate(source: string, splitAt: SplitAt, perPage: number): Page[] {
  const pieces = splitPieces(source, splitAt);
  if (pieces.length === 0) return [{ start: 0, end: source.length }];
  const pages: Page[] = [];
  for (let index = 0; index < pieces.length; index += perPage) {
    const group = pieces.slice(index, index + perPage);
    pages.push({ start: group[0]!.start, end: group[group.length - 1]!.end });
  }
  return pages;
}
