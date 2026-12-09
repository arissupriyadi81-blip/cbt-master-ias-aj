import { createElement, Fragment, type ReactNode } from 'react';
import { parseRichTextNodes, type RichTextAlign, type RichTextNode } from '../../utils/richText';

const ALIGN_CLASSES: Record<RichTextAlign, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
  justify: 'text-justify',
};

function renderNode(node: RichTextNode, key: string): ReactNode {
  if (node.type === 'text') {
    return node.text;
  }

  if (node.tag === 'br') {
    return <br key={key} />;
  }

  const children = node.children.map((child, idx) => renderNode(child, `${key}-${idx}`));
  const alignClass = node.align ? ALIGN_CLASSES[node.align] : '';

  switch (node.tag) {
    case 'p':
      return (
        <p key={key} className={`mb-1.5 last:mb-0 ${alignClass}`.trim()}>
          {children.length > 0 ? children : <br />}
        </p>
      );
    case 'div':
      return (
        <div key={key} className={`mb-1 last:mb-0 ${alignClass}`.trim()}>
          {children.length > 0 ? children : <br />}
        </div>
      );
    case 'h3':
      return (
        <h3 key={key} className={`text-base font-bold mb-1.5 last:mb-0 ${alignClass}`.trim()}>
          {children}
        </h3>
      );
    case 'h4':
      return (
        <h4 key={key} className={`text-sm font-bold mb-1 last:mb-0 ${alignClass}`.trim()}>
          {children}
        </h4>
      );
    case 'ul':
      return (
        <ul key={key} className="list-disc pl-5 mb-2 last:mb-0 space-y-0.5">
          {children}
        </ul>
      );
    case 'ol':
      return (
        <ol key={key} className="list-decimal pl-5 mb-2 last:mb-0 space-y-0.5">
          {children}
        </ol>
      );
    case 'li':
      return (
        <li key={key} className={alignClass || undefined}>
          {children}
        </li>
      );
    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="border-l-3 border-emerald-600/60 pl-3 italic text-slate-600 dark:text-slate-300 my-2"
        >
          {children}
        </blockquote>
      );
    case 'code':
      return (
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[0.9em]"
        >
          {children}
        </code>
      );
    case 'pre':
      return (
        <pre
          key={key}
          className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-xs overflow-x-auto my-2"
        >
          {children}
        </pre>
      );
    case 'u':
      return (
        <u key={key} className="underline">
          {children}
        </u>
      );
    case 's':
      return (
        <s key={key} className="line-through">
          {children}
        </s>
      );
    default:
      return createElement(
        node.tag,
        { key, className: alignClass || undefined },
        ...children,
      );
  }
}

interface RichTextContentProps {
  html: string | null | undefined;
  className?: string;
}

export function RichTextContent({ html, className = '' }: RichTextContentProps) {
  const nodes = parseRichTextNodes(html);
  if (nodes.length === 0) return null;

  return (
    <div className={`leading-relaxed break-words ${className}`.trim()}>
      <Fragment>{nodes.map((node, idx) => renderNode(node, `rt-${idx}`))}</Fragment>
    </div>
  );
}
