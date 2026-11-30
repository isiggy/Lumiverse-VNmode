import { describe, expect, test } from 'bun:test';
import { paginate, splitPieces } from './pages';

const text = (source: string, ranges: { start: number; end: number }[]) => ranges.map((range) => source.slice(range.start, range.end));

describe('splitPieces', () => {
  test('paragraphs are split at blank lines, lines inside a paragraph stay together', () => {
    const source = 'One\nstill one\n\n\nTwo\n\n  Three  ';
    expect(text(source, splitPieces(source, 'paragraph'))).toEqual(['One\nstill one', 'Two', 'Three']);
  });

  test('line mode splits every line', () => {
    const source = 'She looks up.\nThen back.\n\nThen up again.';
    expect(text(source, splitPieces(source, 'line'))).toEqual(['She looks up.', 'Then back.', 'Then up again.']);
  });

  test('a fenced code block stays in one piece, blank lines and all', () => {
    const source = 'Before\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\nAfter';
    expect(text(source, splitPieces(source, 'paragraph'))).toEqual(['Before', '```js\nconst a = 1;\n\nconst b = 2;\n```\nAfter']);
    expect(text(source, splitPieces(source, 'line'))).toEqual(['Before', '```js\nconst a = 1;\n\nconst b = 2;\n```', 'After']);
  });

  test('table rows stay together in line mode', () => {
    const source = 'Intro\n| a | b |\n| - | - |\n| 1 | 2 |\nOutro';
    expect(text(source, splitPieces(source, 'line'))).toEqual(['Intro', '| a | b |\n| - | - |\n| 1 | 2 |', 'Outro']);
  });

  test('an HTML block spanning blank lines stays in one piece', () => {
    const source = '<div class="x">\n<p>hi</p>\n\n</div>\nlast';
    expect(text(source, splitPieces(source, 'paragraph'))).toEqual(['<div class="x">\n<p>hi</p>\n\n</div>\nlast']);
  });

  test('self-closing and inline tags don’t hold pieces open', () => {
    const source = 'A <span>short</span> one\n\n<div />\n\nNext';
    expect(text(source, splitPieces(source, 'paragraph'))).toEqual(['A <span>short</span> one', '<div />', 'Next']);
  });
});

describe('paginate', () => {
  test('groups pieces into pages', () => {
    const source = 'A\n\nB\n\nC\n\nD\n\nE';
    expect(text(source, paginate(source, 'paragraph', 2))).toEqual(['A\n\nB', 'C\n\nD', 'E']);
  });

  test('a message with no text has one empty page', () => {
    expect(paginate('', 'paragraph', 2)).toEqual([{ start: 0, end: 0 }]);
    expect(paginate('\n\n', 'line', 3)).toEqual([{ start: 0, end: 2 }]);
  });
});
