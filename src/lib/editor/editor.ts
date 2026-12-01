import { spelling } from './spelling';
import { EditorSelection, EditorState, Prec, RangeSetBuilder, StateEffect, StateField, type Extension } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  keymap,
  type DecorationSet,
  type ViewUpdate, highlightActiveLine } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, insertNewline } from '@codemirror/commands';
import { forEditor } from '../shortcuts.ts';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { markdown, markdownLanguage, insertNewlineContinueMarkup } from '@codemirror/lang-markdown';
import { livePreview } from './livepreview';
import { sentenceAt } from './sentence';
import { noteTrouble } from '../trouble';
import { selectionToolbar, type ToolbarOptions } from './toolbar';
import { tags } from '@lezer/highlight';
import { smallestChange } from './diff';
import type { MentionScanner } from '../index/scanner';

/**
 * The text editor (architecture decision 8). The document is always the file's exact
 * markdown. Styling, paragraph spacing, and automatic links are drawn over the text
 * and never change it, so saving writes back only what the writer typed.
 */

/** Holds the current scanner, so a rebuilt index can update links without a new editor. */
export interface ScannerRef {
  current: MentionScanner;
  selfId: string;
  /** The entry open in the next pane, whose name is marked. */
  next?: string | null;
}

const rescan = StateEffect.define<null>();

/** Tells an editor that the index changed and its links should be redrawn. */
export function refreshMentions(view: EditorView) {
  view.dispatch({ effects: rescan.of(null) });
}

function mentionPlugin(ref: ScannerRef, onMention: (id: string) => void): Extension {
  const build = (view: EditorView): DecorationSet => {
    const ranges = [];
    for (const { from, to } of view.visibleRanges) {
      let pos = from;
      while (pos <= to) {
        const line = view.state.doc.lineAt(pos);
        // A heading names a part of the page, so a name inside one is left unlinked
        // (Cerys, November 27).
        // A line is a paragraph here, and each name links once in it, where it is first said.
        for (const m of /^#{1,6}\s/.test(line.text) ? [] : ref.current.firsts(line.text)) {
          if (m.id === ref.selfId) continue;
          // A game's own terms are marked apart from the world's names (lib/game/links.ts).
          const mark = m.id.startsWith('game:') ? 'cm-term' : m.id === ref.next ? 'cm-mention cm-mention-open' : 'cm-mention';
          ranges.push(Decoration.mark({ class: mark, attributes: { 'data-entry': m.id } }).range(line.from + m.start, line.from + m.end));
        }
        pos = line.to + 1;
      }
    }
    return Decoration.set(ranges, true);
  };

  return [
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet;
        constructor(view: EditorView) {
          this.decorations = build(view);
        }
        update(u: ViewUpdate) {
          if (u.docChanged || u.viewportChanged || u.transactions.some((t) => t.effects.some((e) => e.is(rescan)))) {
            this.decorations = build(u.view);
          }
        }
      },
      { decorations: (v) => v.decorations },
    ),
    // A click on a name places the cursor, as in any editor, and also opens the name's
    // entry in the pane to the right.
    EditorView.domEventHandlers({
      mousedown(event) {
        const el = (event.target as HTMLElement).closest<HTMLElement>('[data-entry]');
        if (el?.dataset.entry) onMention(el.dataset.entry);
        return false;
      },
    }),
  ];
}

/** Blank lines between paragraphs are drawn short, so paragraphs read as spaced prose. */
const paragraphGaps = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view);
    }
    build(view: EditorView): DecorationSet {
      const ranges = [];
      for (const { from, to } of view.visibleRanges) {
        let pos = from;
        while (pos <= to) {
          const line = view.state.doc.lineAt(pos);
          if (line.text.trim() === '') ranges.push(Decoration.line({ class: 'cm-gap' }).range(line.from));
          pos = line.to + 1;
        }
      }
      return Decoration.set(ranges);
    }
  },
  { decorations: (v) => v.decorations },
);

/**
 * The blank line between two paragraphs is one step for the cursor, not a line to type
 * on (Cerys, October 24). Arrow keys pass over it, Backspace at the start of a paragraph
 * joins it to the one above, and a click on the gap lands at the edge of a paragraph.
 * The blank line stays in the file, so the markdown keeps its spacing.
 *
 * Where blank lines run longer, as they do just after Enter makes room for a new
 * paragraph, the first blank line after a paragraph and the last one before the next
 * are steps too (Cerys, November 1). So one Up arrow from a fresh paragraph returns to
 * the end of the one above, as in other editors, and text typed in the room Enter made
 * always has a blank line on each side.
 */
const gapField = StateField.define<DecorationSet>({
  create: (state) => findGaps(state),
  update: (gaps, tr) => (tr.docChanged ? findGaps(tr.state) : gaps),
});

const gapMark = Decoration.mark({});

function findGaps(state: EditorState): DecorationSet {
  const doc = state.doc;
  const code: { from: number; to: number }[] = [];
  syntaxTree(state).iterate({
    enter(node) {
      if (node.name === 'FencedCode' || node.name === 'CodeBlock') {
        code.push({ from: node.from, to: node.to });
        return false;
      }
    },
  });
  const builder = new RangeSetBuilder<Decoration>();
  const blank = (n: number) => doc.line(n).text.trim() === '';
  const inCode = (n: number) => code.some((c) => c.from < doc.line(n).from && c.to > doc.line(n).to);
  for (let n = 2; n <= doc.lines; n++) {
    if (!blank(n) || blank(n - 1)) continue;
    // A run of blank lines starts at n, after the paragraph on line n - 1.
    let end = n;
    while (end + 1 <= doc.lines && blank(end + 1)) end++;
    const above = doc.line(n - 1);
    const below = end < doc.lines ? doc.line(end + 1) : null;
    if (!inCode(n)) {
      if (n === end && below) {
        builder.add(above.to, below.from, gapMark);
      } else if (n < end) {
        // The first blank line after the paragraph, and, before a paragraph that follows,
        // the last blank line before it.
        builder.add(above.to, doc.line(n + 1).from, gapMark);
        if (below) builder.add(doc.line(end - 1).to, below.from, gapMark);
      }
    }
    n = end;
  }
  return builder.finish();
}

/**
 * Up and Down keep the cursor's place across the line when they cross the gap between
 * two paragraphs (Cerys, November 11). Without this the gap, being one step, would send
 * Up to the end of the paragraph above and Down to the start of the one below.
 */
function stepLine(view: EditorView, forward: boolean, extend: boolean): boolean {
  const sel = view.state.selection.main;
  if (view.state.selection.ranges.length > 1 || (!extend && !sel.empty)) return false;
  const gaps = view.state.field(gapField);
  const here = view.coordsAtPos(sel.head, sel.assoc || 1);
  const next = view.moveVertically(sel, forward);
  // A file ends with one empty line, directly under its last paragraph. Down from that
  // paragraph would rest there, where typing starts a line and not a paragraph (Cerys,
  // November 21), so the cursor goes to the end of the paragraph and stops.
  const doc = view.state.doc;
  const landing = doc.lineAt(next.head);
  if (forward && !extend && landing.number === doc.lines && landing.number > 1 && landing.text.trim() === '' && sel.head < landing.from) {
    const last = doc.line(landing.number - 1);
    if (last.text.trim() !== '') {
      if (sel.head !== last.to) view.dispatch({ selection: EditorSelection.cursor(last.to, -1), scrollIntoView: true, userEvent: 'select' });
      return true;
    }
  }
  let crossed = false;
  gaps.between(Math.min(sel.head, next.head), Math.max(sel.head, next.head), (from, to) => {
    if ((forward ? to : from) === next.head) crossed = true;
  });
  if (!crossed || !here) return false;
  const box = view.contentDOM.getBoundingClientRect();
  const goal = sel.goalColumn ?? here.left - box.left;
  const row = view.coordsAtPos(next.head, forward ? 1 : -1);
  if (!row) return false;
  const pos = view.posAtCoords({ x: box.left + goal, y: (row.top + row.bottom) / 2 }, false);
  const line = view.state.doc.lineAt(next.head);
  const head = Math.min(line.to, Math.max(line.from, pos));
  view.dispatch({
    selection: extend ? EditorSelection.range(sel.anchor, head, goal) : EditorSelection.cursor(head, forward ? 1 : -1, undefined, goal),
    scrollIntoView: true,
    userEvent: 'select',
  });
  return true;
}

const paragraphStep = [
  gapField,
  EditorView.atomicRanges.of((view) => view.state.field(gapField)),
  Prec.high(
    keymap.of([
      { key: 'ArrowUp', run: (v) => stepLine(v, false, false), shift: (v) => stepLine(v, false, true) },
      { key: 'ArrowDown', run: (v) => stepLine(v, true, false), shift: (v) => stepLine(v, true, true) },
    ]),
  ),
];

/**
 * Enter starts a new paragraph by writing the blank line markdown needs, so the writer
 * presses it once (design: typography). Inside lists and quotes it continues the list
 * or quote instead. Shift-Enter writes a single line break.
 */
const paragraphKeys = Prec.high(
  keymap.of([
    {
      key: 'Enter',
      run: (view) => {
        const line = view.state.doc.lineAt(view.state.selection.main.head);
        if (/^\s*([-*+]|\d+[.)]|>)\s/.test(line.text)) return insertNewlineContinueMarkup(view);
        if (line.text.trim() === '') return insertNewline(view);
        view.dispatch(view.state.replaceSelection('\n\n'));
        return true;
      },
    },
    { key: 'Shift-Enter', run: insertNewline },
  ]),
);

const markdownStyle = HighlightStyle.define([
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.quote, color: 'var(--text-soft)' },
  { tag: tags.link, color: 'var(--structure)' },
  { tag: tags.url, color: 'var(--muted)' },
  { tag: tags.monospace, fontFamily: 'var(--font-label)', fontSize: '0.9em' },
  { tag: [tags.processingInstruction, tags.meta, tags.contentSeparator], color: 'var(--muted)' },
]);

const theme = EditorView.theme(
  {
    '&': { color: 'var(--text)', backgroundColor: 'transparent', fontSize: 'var(--prose-size)' },
    '.cm-content': { fontFamily: 'var(--font-body)', lineHeight: 'var(--prose-leading)', caretColor: 'var(--structure-soft)', padding: '0' },
    '.cm-line': { padding: '0' },
    // The cursor's line is marked so a document can light it. On its own the mark shows nothing.
    '.cm-activeLine': { backgroundColor: 'transparent' },
    '.cm-gap': { lineHeight: '0.9' },
    '&.cm-focused': { outline: 'none' },
    '.cm-cursor': { borderLeftColor: 'var(--structure-soft)', borderLeftWidth: '2px' },
    '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': { backgroundColor: 'var(--structure-deep) !important' },
    '.cm-mention': { color: 'var(--name)', cursor: 'pointer' },
    '.cm-mention-open': { backgroundColor: 'var(--accent-wash)' },
    // A game term, set as the Radiance rulebook sets one: small capitals in its own color.
    '.cm-term': { color: 'var(--structure)', fontVariantCaps: 'all-small-caps', fontSize: '1.1em', letterSpacing: '0.04em', cursor: 'pointer' },
    '.cm-md-link': { color: 'var(--structure)' },
    '.cm-underline': { textDecoration: 'underline', textUnderlineOffset: '0.15em' },
    '.cm-h1': { fontFamily: 'var(--font-display)', fontSize: '2.2em', letterSpacing: '0.02em', lineHeight: '1.2' },
    '.cm-h2, .cm-h3, .cm-h4, .cm-h5, .cm-h6': {
      fontFamily: 'var(--font-label)',
      fontSize: '12px',
      letterSpacing: '0.12em',
      textTransform: 'uppercase',
      color: 'var(--structure)',
      paddingTop: '1.2em !important',
    },
    '.cm-bullet': { color: 'var(--muted)', padding: '0 0.35em 0 0.1em' },
    '.cm-rule': { display: 'inline-block', width: '100%', borderTop: '1px solid var(--rule)', verticalAlign: 'middle' },
    '.cm-quote': { borderLeft: '2px solid var(--rule-strong)', paddingLeft: '16px !important', color: 'var(--text-soft)' },
    '.cm-callout-narrator': { borderLeftColor: 'var(--structure)', backgroundColor: 'var(--surface)', color: 'var(--text)' },
    // A rumor: suspected, not known (Cerys, November 14). A settled one steps back.
    '.cm-callout-rumor': { borderLeftColor: 'var(--accent)', borderLeftStyle: 'dashed', backgroundColor: 'var(--accent-wash)', color: 'var(--text)' },
    '.cm-callout-rumor .cm-callout-label': { color: 'var(--accent)' },
    '.cm-callout-settled': { backgroundColor: 'transparent', color: 'var(--text-soft)' },
    '.cm-callout-label': {
      fontFamily: 'var(--font-label)',
      fontSize: '11px',
      letterSpacing: '0.12em',
      textTransform: 'uppercase',
      color: 'var(--structure)',
    },
    '.cm-outline-fold': {
      display: 'flex',
      gap: '10px',
      alignItems: 'baseline',
      margin: '4px 0 2px',
      padding: '6px 10px',
      borderLeft: '2px solid var(--structure-deep)',
      cursor: 'pointer',
      color: 'var(--muted)',
      fontSize: '14px',
      lineHeight: '1.4',
    },
    '.cm-outline-fold:hover': { borderLeftColor: 'var(--structure)', color: 'var(--text-soft)' },
    '.cm-outline-label': {
      fontFamily: 'var(--font-label)',
      fontSize: '11px',
      letterSpacing: '0.12em',
      textTransform: 'uppercase',
      color: 'var(--structure)',
      flexShrink: '0',
    },
    // The beat wraps, so a long one reads in full and never pushes the page sideways (Cerys, November 1).
    '.cm-outline-text': { whiteSpace: 'normal', overflowWrap: 'anywhere', minWidth: '0' },
    '.cm-write-here': {
      margin: '18px 0 0',
      padding: '10px 0',
      color: 'var(--muted)',
      fontStyle: 'italic',
      cursor: 'text',
      borderTop: '1px dashed var(--line)',
    },
    '.cm-write-here:hover': { color: 'var(--text-soft)' },
  },
  { dark: true },
);

export function createEditor(options: {
  parent: HTMLElement;
  doc: string;
  /** The entry's title, whose heading hides because the title shows above the editor. */
  title: string;
  scanner: ScannerRef;
  onChange: (doc: string) => void;
  onMention: (id: string) => void;
  /** Called with the cursor's position whenever it moves. */
  onCursor?: (pos: number) => void;
  /** Called when a chapter's folded outline is clicked, with where its outline starts. */
  onOutline?: (at: number) => void;
  /** What the selection toolbar offers. */
  toolbar?: ToolbarOptions;
}): EditorView {
  return new EditorView({
    parent: options.parent,
    state: EditorState.create({
      doc: options.doc,
      extensions: [
        history(),
        paragraphKeys,
        keymap.of([...forEditor(defaultKeymap), ...historyKeymap]),
        markdown({ base: markdownLanguage }),
        livePreview(options.title, options.onOutline ?? null),
        syntaxHighlighting(markdownStyle),
        EditorView.lineWrapping,
        paragraphGaps,
        paragraphStep,
        mentionPlugin(options.scanner, options.onMention),
        theme,
        options.toolbar ? selectionToolbar(options.toolbar) : [],
        highlightActiveLine(),
        sentenceFocus,
        spelling,
        EditorView.exceptionSink.of((e) => noteTrouble('editor', e)),
        deadKeys,
        EditorView.updateListener.of((u) => {
          if (u.docChanged) options.onChange(u.state.doc.toString());
          if (u.selectionSet || u.docChanged) options.onCursor?.(u.state.selection.main.head);
        }),
      ],
    }),
  });
}

/**
 * Notes a letter key that changed nothing (Cerys, November 13: typing stopped in a page
 * and nothing said why). The note says what the editor held at that moment, which is
 * what is needed to find the cause afterward.
 */
const deadKeys = EditorView.domEventHandlers({
  keydown(event, view) {
    if (event.key.length !== 1 || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return false;
    const doc = view.state.doc;
    setTimeout(() => {
      if (view.state.doc !== doc || !view.dom.isConnected) return;
      const sel = view.state.selection.main;
      const line = doc.lineAt(sel.head);
      const active = document.activeElement as HTMLElement | null;
      noteTrouble('a key changed nothing', {
        key: event.key === ' ' ? 'space' : 'a letter',
        prevented: event.defaultPrevented,
        focused: view.hasFocus,
        composing: view.composing,
        editable: view.contentDOM.contentEditable,
        readOnly: view.state.readOnly,
        active: active ? `${active.tagName}.${active.className}`.slice(0, 80) : 'nothing',
        selection: [sel.anchor, sel.head],
        line: line.number,
        lines: doc.lines,
        lineStarts: line.text.slice(0, 40),
        firstLine: doc.line(1).text.slice(0, 40),
      });
    }, 500);
    return false;
  },
});

/**
 * Marks the parts of the cursor's paragraph that lie outside the sentence being written,
 * so the page can let them step back a little while the writer types (Cerys, November 11).
 * Headings are left alone.
 */
const farFromCursor = Decoration.mark({ class: 'cm-far' });
const sentenceFocus = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.selectionSet) this.decorations = this.build(u.view);
    }
    build(view: EditorView): DecorationSet {
      const line = view.state.doc.lineAt(view.state.selection.main.head);
      const builder = new RangeSetBuilder<Decoration>();
      if (!line.text.trim() || /^#{1,6}\s/.test(line.text)) return builder.finish();
      const s = sentenceAt(line.text, view.state.selection.main.head - line.from);
      if (s.from > 0) builder.add(line.from, line.from + s.from, farFromCursor);
      if (s.to < line.length) builder.add(line.from + s.to, line.to, farFromCursor);
      return builder.finish();
    }
  },
  { decorations: (v) => v.decorations },
);

/**
 * Where a chapter's heading is now. A remembered position can be a little out of date
 * after edits above it, so the heading is found by its title, at the occurrence nearest
 * to where it was. Without a title, or when no heading has it, the position stands.
 */
export function headingNear(view: EditorView, pos: number, title?: string): number {
  if (!title) return pos;
  const doc = view.state.doc;
  let best = -1;
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n);
    const m = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line.text);
    if (m && m[1].trim() === title && (best < 0 || Math.abs(line.from - pos) < Math.abs(best - pos))) best = line.from;
  }
  return best < 0 ? pos : best;
}

/**
 * Scrolls `pos` to the top of the view, for jumping to a chapter. When `pos` is a
 * heading, the cursor goes to the first line of text below it, so the heading keeps
 * its finished look instead of showing its marks.
 */
export function jumpTo(view: EditorView, pos: number) {
  const doc = view.state.doc;
  const at = Math.min(pos, doc.length);
  let cursor = at;
  let line = doc.lineAt(at);
  if (/^#{1,6}\s/.test(line.text)) {
    // Past blank lines and the chapter's folded outline, to the first line of prose. A
    // chapter with no prose yet gets the cursor on an empty line of its own instead, so
    // typing never lands in the next chapter's heading.
    let inOutline = false;
    let blanks: number[] = [];
    while (line.number < doc.lines) {
      line = doc.line(line.number + 1);
      if (/^>\s*\[!outline\]/i.test(line.text)) inOutline = true;
      else if (inOutline && !/^>/.test(line.text)) inOutline = false;
      if (inOutline) blanks = [];
      else if (line.text.trim() === '') blanks.push(line.from);
      else break;
    }
    const prose = line.text.trim() !== '' && !/^#{1,6}\s/.test(line.text) && !inOutline;
    if (prose) cursor = line.from;
    else if (line.text.trim() === '') cursor = line.from;
    else cursor = blanks[1] ?? blanks[0] ?? line.from;
  }
  view.dispatch({ selection: { anchor: cursor }, effects: EditorView.scrollIntoView(at, { y: 'start', yMargin: 24 }) });
  view.focus();
}

/** Replaces the whole document, used when a file changes in another program. */
/** Brings in text changed elsewhere, touching only what differs so the cursor stays put. */
export function replaceDoc(view: EditorView, doc: string) {
  const change = smallestChange(view.state.doc.toString(), doc);
  if (change) view.dispatch({ changes: change });
}
