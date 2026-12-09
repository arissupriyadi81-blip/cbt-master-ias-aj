export type RichTextAlign = 'left' | 'center' | 'right' | 'justify';

export type RichTextTag =
  | 'p'
  | 'div'
  | 'br'
  | 'b'
  | 'strong'
  | 'i'
  | 'em'
  | 'u'
  | 's'
  | 'sub'
  | 'sup'
  | 'code'
  | 'pre'
  | 'blockquote'
  | 'ul'
  | 'ol'
  | 'li'
  | 'h3'
  | 'h4'
  | 'span';

export type RichTextNode =
  | { type: 'text'; text: string }
  | {
      type: 'element';
      tag: RichTextTag;
      align?: RichTextAlign;
      children: RichTextNode[];
    };

const BLOCKED_CONTAINER_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'noscript',
  'template',
  'textarea',
  'title',
]);

const VOID_HTML_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'wbr']);

const TAG_NORMALIZATION: Record<string, RichTextTag> = {
  p: 'p',
  div: 'div',
  br: 'br',
  b: 'b',
  strong: 'strong',
  i: 'i',
  em: 'em',
  u: 'u',
  s: 's',
  strike: 's',
  del: 's',
  sub: 'sub',
  sup: 'sup',
  code: 'code',
  pre: 'pre',
  blockquote: 'blockquote',
  ul: 'ul',
  ol: 'ol',
  li: 'li',
  h1: 'h3',
  h2: 'h3',
  h3: 'h3',
  h4: 'h4',
  h5: 'h4',
  h6: 'h4',
  span: 'span',
};

const VALID_ALIGNS = new Set<RichTextAlign>(['left', 'center', 'right', 'justify']);

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractSafeAlign(attrString: string): RichTextAlign | undefined {
  const styleMatch = attrString.match(/text-align\s*:\s*(left|center|right|justify)/i);
  if (styleMatch) {
    const val = styleMatch[1].toLowerCase() as RichTextAlign;
    if (VALID_ALIGNS.has(val)) return val;
  }
  const alignMatch = attrString.match(/\balign\s*=\s*["']?(left|center|right|justify)["']?/i);
  if (alignMatch) {
    const val = alignMatch[1].toLowerCase() as RichTextAlign;
    if (VALID_ALIGNS.has(val)) return val;
  }
  return undefined;
}

/**
 * Parses HTML (or legacy plain text) into a strictly whitelisted AST so rendering
 * never touches innerHTML/dangerouslySetInnerHTML and blocks XSS vectors completely.
 */
export function parseRichTextNodes(input: string | null | undefined): RichTextNode[] {
  const raw = String(input ?? '');
  if (!raw.trim()) return [];

  // Strip HTML comments first
  const cleaned = raw.replace(/<!--[\s\S]*?-->/g, '');

  // If input looks like plain text without tags, preserve lines cleanly
  if (!/<[a-z/!][^>]*>/i.test(cleaned)) {
    const lines = cleaned.split(/\r?\n/);
    const nodes: RichTextNode[] = [];
    lines.forEach((line, idx) => {
      if (idx > 0) {
        nodes.push({ type: 'element', tag: 'br', children: [] });
      }
      if (line.length > 0) {
        nodes.push({ type: 'text', text: decodeBasicEntities(line) });
      }
    });
    return nodes;
  }

  const rootChildren: RichTextNode[] = [];
  const stack: Array<{ tag: RichTextTag; align?: RichTextAlign; children: RichTextNode[] }> = [];
  let blockedDepth = 0;

  const pushNode = (node: RichTextNode) => {
    if (blockedDepth > 0) return;
    if (stack.length > 0) {
      stack[stack.length - 1].children.push(node);
    } else {
      rootChildren.push(node);
    }
  };

  const tokenRegex = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      const textChunk = cleaned.slice(lastIndex, match.index);
      if (textChunk) {
        pushNode({ type: 'text', text: decodeBasicEntities(textChunk) });
      }
    }
    lastIndex = tokenRegex.lastIndex;

    const fullToken = match[0];
    const tagName = match[1].toLowerCase();
    const attrString = match[2] || '';
    const isClosing = fullToken.startsWith('</');
    const isSelfClosing = fullToken.endsWith('/>') || VOID_HTML_TAGS.has(tagName);

    if (BLOCKED_CONTAINER_TAGS.has(tagName)) {
      if (isClosing) {
        blockedDepth = Math.max(0, blockedDepth - 1);
      } else if (!isSelfClosing) {
        blockedDepth++;
      }
      continue;
    }

    if (blockedDepth > 0) {
      continue;
    }

    const mappedTag = TAG_NORMALIZATION[tagName];
    if (!mappedTag) {
      // Unknown/unsafe tag (e.g. a, img, form): ignore tag wrapper while keeping safe inner text
      continue;
    }

    if (mappedTag === 'br') {
      pushNode({ type: 'element', tag: 'br', children: [] });
      continue;
    }

    if (isClosing) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === mappedTag) {
          // Close down to matching tag
          while (stack.length > i) {
            const popped = stack.pop()!;
            const elNode: RichTextNode = {
              type: 'element',
              tag: popped.tag,
              align: popped.align,
              children: popped.children,
            };
            pushNode(elNode);
          }
          break;
        }
      }
      continue;
    }

    const align = extractSafeAlign(attrString);
    if (isSelfClosing) {
      pushNode({ type: 'element', tag: mappedTag, align, children: [] });
    } else {
      stack.push({ tag: mappedTag, align, children: [] });
    }
  }

  if (lastIndex < cleaned.length) {
    const trailing = cleaned.slice(lastIndex);
    if (trailing) {
      pushNode({ type: 'text', text: decodeBasicEntities(trailing) });
    }
  }

  // Unwind any unclosed elements cleanly
  while (stack.length > 0) {
    const popped = stack.pop()!;
    const elNode: RichTextNode = {
      type: 'element',
      tag: popped.tag,
      align: popped.align,
      children: popped.children,
    };
    if (stack.length > 0) {
      stack[stack.length - 1].children.push(elNode);
    } else {
      rootChildren.push(elNode);
    }
  }

  return rootChildren;
}

function serializeNodes(nodes: RichTextNode[]): string {
  return nodes
    .map((node) => {
      if (node.type === 'text') {
        return escapeHtml(node.text);
      }
      if (node.tag === 'br') {
        return '<br>';
      }
      const styleAttr = node.align ? ` style="text-align: ${node.align}"` : '';
      return `<${node.tag}${styleAttr}>${serializeNodes(node.children)}</${node.tag}>`;
    })
    .join('');
}

/**
 * Sanitizes rich text HTML for safe storage or re-hydration inside contentEditable.
 */
export function sanitizeRichTextHtml(input: string | null | undefined): string {
  return serializeNodes(parseRichTextNodes(input));
}

const BLOCK_TAGS = new Set<RichTextTag>([
  'p',
  'div',
  'br',
  'blockquote',
  'ul',
  'ol',
  'li',
  'h3',
  'h4',
  'pre',
]);

function extractPlainFromNodes(nodes: RichTextNode[]): string {
  const parts: string[] = [];
  for (const node of nodes) {
    if (node.type === 'text') {
      parts.push(node.text);
    } else if (node.tag === 'br') {
      parts.push(' ');
    } else {
      const inner = extractPlainFromNodes(node.children);
      if (BLOCK_TAGS.has(node.tag)) {
        parts.push(` ${inner} `);
      } else {
        parts.push(inner);
      }
    }
  }
  return parts.join('');
}

/**
 * Strips all rich text markup to normalized plain text for keyword grading,
 * empty-state checks, and compact previews.
 */
export function stripRichTextToPlain(input: string | null | undefined): string {
  const nodes = parseRichTextNodes(input);
  return extractPlainFromNodes(nodes).replace(/\s+/g, ' ').trim();
}

export function isRichTextEmpty(input: string | null | undefined): boolean {
  return stripRichTextToPlain(input) === '';
}
