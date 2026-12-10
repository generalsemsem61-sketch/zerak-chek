import { useEffect, useMemo, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

type Hljs = typeof import('highlight.js/lib/common').default;
let hljsMod: Hljs | null = null;
let hljsPromise: Promise<Hljs> | null = null;
/** Syntax highlighting is ~90 kB, so it is loaded after the first paint. */
function loadHighlighter(): Promise<Hljs> {
  if (!hljsPromise) {
    hljsPromise = import('highlight.js/lib/common').then((mod) => {
      hljsMod = (mod.default || mod) as Hljs;
      return hljsMod;
    });
  }
  return hljsPromise;
}

type KatexModule = typeof import('katex');
let katexPromise: Promise<KatexModule> | null = null;
function loadKatex(): Promise<KatexModule> {
  if (!katexPromise) {
    katexPromise = Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([mod]) => (mod.default || mod) as KatexModule);
  }
  return katexPromise;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const renderer = new marked.Renderer();
renderer.code = function code(codeOrToken: unknown, langArg?: string) {
  const token = codeOrToken as { text?: string; lang?: string };
  const text = typeof codeOrToken === 'string' ? codeOrToken : token.text || '';
  const lang = (typeof codeOrToken === 'string' ? langArg : token.lang) || '';
  const language = lang.trim().split(/\s+/)[0].toLowerCase();
  let html: string;
  let label = language || 'text';
  try {
    if (hljsMod && language && hljsMod.getLanguage(language)) {
      html = hljsMod.highlight(text, { language }).value;
    } else {
      html = escapeHtml(text);
    }
  } catch {
    html = escapeHtml(text);
  }
  return `<div class="code-block"><div class="code-block-head"><span>${escapeHtml(label)}</span><button type="button" class="code-copy" data-code="${encodeURIComponent(text)}">Copy</button></div><pre><code class="hljs">${html}</code></pre></div>`;
};
renderer.link = function link(hrefOrToken: unknown, titleArg?: string, textArg?: string) {
  const token = hrefOrToken as { href?: string; title?: string; text?: string };
  const href = typeof hrefOrToken === 'string' ? hrefOrToken : token.href || '';
  const text = typeof hrefOrToken === 'string' ? textArg || href : token.text || href;
  const safe = /^(https?:|mailto:)/i.test(href) ? href : '#';
  return `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a>`;
};

marked.setOptions({ gfm: true, breaks: true });

function hasMath(src: string) {
  return /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(^|[^$\\])\$[^\$\n]+?\$/.test(src);
}

function renderMarkdown(src: string, katex: KatexModule | null): string {
  const mathStore: string[] = [];
  const codeStore: string[] = [];
  const putMath = (tex: string, display: boolean) => {
    try {
      mathStore.push(katex ? katex.renderToString(tex.trim(), { displayMode: display, throwOnError: false, output: 'htmlAndMathml' }) : escapeHtml(tex));
    } catch {
      mathStore.push(`<code>${escapeHtml(tex)}</code>`);
    }
    return `@@MATH${mathStore.length - 1}@@`;
  };

  let text = src.replace(/```[\s\S]*?```|`[^`\n]+`/g, (m) => {
    codeStore.push(m);
    return `@@CODE${codeStore.length - 1}@@`;
  });
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex) => putMath(tex, true));
  text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_m, tex) => putMath(tex, true));
  text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_m, tex) => putMath(tex, false));
  text = text.replace(/(^|[^$\\])\$([^\$\n]+?)\$/g, (_m, pre, tex) => `${pre}${putMath(tex, false)}`);
  text = text.replace(/@@CODE(\d+)@@/g, (_m, i) => codeStore[Number(i)]);

  let html = marked.parse(text, { renderer }) as string;
  html = DOMPurify.sanitize(html, {
    ADD_TAGS: ['button'],
    ADD_ATTR: ['data-code', 'target', 'rel', 'type'],
  });
  html = html.replace(/@@MATH(\d+)@@/g, (_m, i) => mathStore[Number(i)] || '');
  return html;
}

export default function Markdown({ content, streaming = false }: { content: string; streaming?: boolean }) {
  const needsMath = useMemo(() => hasMath(content), [content]);
  const [katex, setKatex] = useState<KatexModule | null>(null);
  const [hljsReady, setHljsReady] = useState(() => !!hljsMod);
  const [throttled, setThrottled] = useState(content);

  useEffect(() => {
    if (hljsReady) return;
    let alive = true;
    loadHighlighter().then(() => alive && setHljsReady(true)).catch(() => {});
    return () => { alive = false; };
  }, [hljsReady]);

  useEffect(() => {
    if (!needsMath || katex) return;
    let alive = true;
    loadKatex().then((mod) => alive && setKatex(mod)).catch(() => {});
    return () => { alive = false; };
  }, [needsMath, katex]);

  // Re-rendering markdown on every token is expensive on old hardware.
  useEffect(() => {
    if (!streaming) {
      setThrottled(content);
      return;
    }
    const timer = window.setTimeout(() => setThrottled(content), 320);
    return () => window.clearTimeout(timer);
  }, [content, streaming]);

  const html = useMemo(() => renderMarkdown(throttled, katex), [throttled, katex, hljsReady]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'BUTTON' && target.dataset.code) {
      const code = decodeURIComponent(target.dataset.code);
      navigator.clipboard?.writeText(code);
      const original = target.textContent;
      target.textContent = 'Copied';
      setTimeout(() => { target.textContent = original; }, 1400);
    }
  };

  return (
    <div
      className="md"
      onClick={handleClick}
      dangerouslySetInnerHTML={{ __html: html }}
      dir="auto"
    />
  );
}
