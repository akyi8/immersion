import { standingOf } from './table/rumors';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import type { WikiIndex } from './index/wiki';

export type View = 'narrator' | 'protagonist';

/** Elements whose text is never turned into automatic links. */
// A heading names a part of the page, so a name inside one is left unlinked (Cerys, November 27).
const NO_LINKS = new Set(['A', 'BUTTON', 'CODE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);

/**
 * Renders an entry's markdown for display. Names that match wiki entries become
 * automatic links drawn over the text (architecture decision 8). The links exist only
 * on screen and are never written to the file. Narrator-only callouts, written in the
 * file as `> [!narrator]`, are kept in Narrator view and removed in Protagonist view
 * (architecture decision 7).
 */
/**
 * What rendered markdown may never hold (code review, November 21). A page imported from
 * elsewhere could otherwise draw a form that looks like the app asking for a passphrase,
 * and send what is typed into it away.
 */
export const SAFE = { FORBID_TAGS: ['form', 'input', 'button', 'textarea', 'select', 'option', 'style', 'iframe', 'object', 'embed'], FORBID_ATTR: ['style', 'formaction'] };

/**
 * Renders a few lines of markdown as they stand, line for line: bold, italic, and code,
 * with no paragraphs, lists, or links. A cell of a sheet uses it to show its text as it
 * will print while keeping each line where the writer typed it.
 */
export function renderLines(markdown: string): string {
  return markdown
    .split('\n')
    .map((line) => DOMPurify.sanitize(marked.parseInline(line, { async: false, gfm: true }) as string, { ...SAFE, ALLOWED_TAGS: ['strong', 'em', 'code', 'del', 'u'] }))
    .join('<br>');
}

/**
 * Renders a piece of markdown to read and not to edit, with no wiki links, such as a CRPG's
 * appendix, whose text is written in the RPG it comes from.
 */
export function renderPlain(markdown: string): string {
  return DOMPurify.sanitize(marked.parse(markdown, { async: false, gfm: true }) as string, SAFE);
}

export function renderBody(markdown: string, index: WikiIndex, selfId: string | null, view: View): string {
  const source = markdown
    .replace(/^[ \t]*\*\*\s*aliases\s*:?\s*\*\*.*(?:\r?\n)?/im, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');
  const html = DOMPurify.sanitize(marked.parse(source, { async: false, gfm: true }) as string, SAFE);
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
  const root = doc.getElementById('root')!;
  // A rule drawn straight under the title only repeats the edge the page already has
  // (Cerys, November 10), so it is left out. The file keeps it.
  const first = root.firstElementChild?.tagName === 'H1' ? root.firstElementChild.nextElementSibling : root.firstElementChild;
  if (first?.tagName === 'HR') first.remove();

  for (const quote of [...root.querySelectorAll('blockquote')]) {
    const first = quote.querySelector('p');
    const match = first?.innerHTML.match(/^\s*\[!(\w+)\][^\S\n]*(?:<br>)?\s*/i);
    if (!first || !match) continue;
    const kind = match[1].toLowerCase();
    if (kind === 'narrator' && view === 'protagonist') {
      quote.remove();
      continue;
    }
    first.innerHTML = first.innerHTML.slice(match[0].length);
    quote.classList.add('callout', `callout-${kind}`);
    const label = doc.createElement('div');
    label.className = 'callout-label';
    label.textContent = kind === 'narrator' ? 'Narrator only' : kind;
    if (kind === 'rumor') {
      // A rumor says how it stands on its tag line (Cerys, November 14).
      const word = /^(\w+)[^\S\n]*(?:<br>|\n|$)\s*/.exec(first.innerHTML);
      const standing = word ? standingOf(word[1]) : 'open';
      if (standing !== 'open') {
        first.innerHTML = first.innerHTML.slice(word![0].length);
        quote.classList.add('callout-settled');
      }
      label.textContent = standing === 'open' ? 'Rumor' : `Rumor · ${standing}`;
    }
    quote.prepend(label);
  }

  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    let el = n.parentElement;
    let skip = false;
    while (el && el !== root) {
      if (NO_LINKS.has(el.tagName)) skip = true;
      el = el.parentElement;
    }
    if (!skip) textNodes.push(n as Text);
  }

  // Each name links once in a paragraph, where it is first said. A paragraph is the
  // nearest block around the text, so a name in bold and again in plain words counts once.
  const BLOCKS = 'p, li, td, th, dd, dt, blockquote, figcaption, div';
  const said = new Map<Element, Set<string>>();
  for (const node of textNodes) {
    const text = node.data;
    const block = node.parentElement?.closest(BLOCKS) ?? root;
    if (!said.has(block)) said.set(block, new Set());
    const mentions = index.scanner.firsts(text, said.get(block)!).filter((m) => m.id !== selfId);
    if (mentions.length === 0) continue;
    const frag = doc.createDocumentFragment();
    let at = 0;
    for (const m of mentions) {
      if (m.start > at) frag.append(text.slice(at, m.start));
      const link = doc.createElement('button');
      link.type = 'button';
      link.className = 'mention';
      link.dataset.entry = m.id;
      link.textContent = text.slice(m.start, m.end);
      frag.append(link);
      at = m.end;
    }
    if (at < text.length) frag.append(text.slice(at));
    node.replaceWith(frag);
  }

  return root.innerHTML;
}
