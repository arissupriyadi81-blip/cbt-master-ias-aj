import { useEffect, useRef, useState, type ClipboardEvent } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  RemoveFormatting,
  Sigma,
  Strikethrough,
  Subscript,
  Superscript,
  Underline,
  Undo2,
} from 'lucide-react';
import {
  isRichTextEmpty,
  parseRichTextNodes,
  sanitizeRichTextHtml,
  type RichTextNode,
} from '../../utils/richText';

interface RichTextEditorProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (html: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  minHeight?: number;
  disabled?: boolean;
  disablePaste?: boolean;
  error?: string | null;
}

const MATH_SYMBOLS = ['±', '×', '÷', '≤', '≥', '≠', '≈', '°', 'π', '√', '∑', 'α', 'β', '→', '←', '↔'];

function buildDomNode(node: RichTextNode, doc: Document): Node {
  if (node.type === 'text') {
    return doc.createTextNode(node.text);
  }
  const el = doc.createElement(node.tag);
  if (node.align) {
    el.style.textAlign = node.align;
  }
  for (const child of node.children) {
    el.appendChild(buildDomNode(child, doc));
  }
  return el;
}

function hydrateEditorDom(container: HTMLElement, rawHtml: string) {
  const nodes = parseRichTextNodes(rawHtml);
  const frag = container.ownerDocument.createDocumentFragment();
  for (const node of nodes) {
    frag.appendChild(buildDomNode(node, container.ownerDocument));
  }
  container.replaceChildren(frag);
}

export function RichTextEditor({
  id,
  label,
  value,
  onChange,
  onBlur,
  placeholder = 'Ketik teks di sini...',
  minHeight = 140,
  disabled = false,
  disablePaste = false,
  error = null,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastSyncedRef = useRef<string>('');
  const [symbolsOpen, setSymbolsOpen] = useState(false);

  // Sync external value changes (e.g., opening editor modal, switching question, resetting)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const sanitizedIncoming = sanitizeRichTextHtml(value);
    if (sanitizedIncoming !== lastSyncedRef.current && sanitizeRichTextHtml(el.innerHTML) !== sanitizedIncoming) {
      hydrateEditorDom(el, value);
      lastSyncedRef.current = sanitizedIncoming;
    }
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const sanitized = sanitizeRichTextHtml(el.innerHTML);
    const normalizedOut = isRichTextEmpty(sanitized) ? '' : sanitized;
    lastSyncedRef.current = sanitizeRichTextHtml(normalizedOut);
    onChange(normalizedOut);
  };

  const runCommand = (command: string, commandValue?: string) => {
    if (disabled) return;
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(command, false, commandValue);
    emitChange();
  };

  const insertSymbol = (symbol: string) => {
    if (disabled) return;
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand('insertText', false, symbol);
    emitChange();
    setSymbolsOpen(false);
  };

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    if (disabled || disablePaste) {
      e.preventDefault();
      return;
    }
    const html = e.clipboardData?.getData('text/html');
    const plain = e.clipboardData?.getData('text/plain') || '';
    if (!html && !plain) return;

    e.preventDefault();
    const el = editorRef.current;
    if (!el) return;

    const nodes = parseRichTextNodes(html || plain);
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const frag = el.ownerDocument.createDocumentFragment();
      let lastNode: Node | null = null;
      for (const n of nodes) {
        const built = buildDomNode(n, el.ownerDocument);
        lastNode = built;
        frag.appendChild(built);
      }
      range.insertNode(frag);
      if (lastNode) {
        range.setStartAfter(lastNode);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } else {
      document.execCommand('insertText', false, plain);
    }
    emitChange();
  };

  const showPlaceholder = isRichTextEmpty(value);

  const toolbarButtons: Array<{
    key: string;
    label: string;
    icon: typeof Bold;
    onClick: () => void;
  }> = [
    { key: 'undo', label: 'Urungkan (Undo)', icon: Undo2, onClick: () => runCommand('undo') },
    { key: 'redo', label: 'Ulangi (Redo)', icon: Redo2, onClick: () => runCommand('redo') },
    {
      key: 'h3',
      label: 'Subjudul',
      icon: Heading3,
      onClick: () => runCommand('formatBlock', 'h3'),
    },
    { key: 'bold', label: 'Tebal (Bold)', icon: Bold, onClick: () => runCommand('bold') },
    { key: 'italic', label: 'Miring (Italic)', icon: Italic, onClick: () => runCommand('italic') },
    {
      key: 'underline',
      label: 'Garis Bawah (Underline)',
      icon: Underline,
      onClick: () => runCommand('underline'),
    },
    {
      key: 'strike',
      label: 'Coret (Strikethrough)',
      icon: Strikethrough,
      onClick: () => runCommand('strikeThrough'),
    },
    {
      key: 'sub',
      label: 'Subskrip (H₂O)',
      icon: Subscript,
      onClick: () => runCommand('subscript'),
    },
    {
      key: 'sup',
      label: 'Superskrip (x²)',
      icon: Superscript,
      onClick: () => runCommand('superscript'),
    },
    {
      key: 'ul',
      label: 'Daftar Poin (Bullet)',
      icon: List,
      onClick: () => runCommand('insertUnorderedList'),
    },
    {
      key: 'ol',
      label: 'Daftar Bernomor',
      icon: ListOrdered,
      onClick: () => runCommand('insertOrderedList'),
    },
    {
      key: 'quote',
      label: 'Kutipan',
      icon: Quote,
      onClick: () => runCommand('formatBlock', 'blockquote'),
    },
    {
      key: 'align-left',
      label: 'Rata Kiri',
      icon: AlignLeft,
      onClick: () => runCommand('justifyLeft'),
    },
    {
      key: 'align-center',
      label: 'Rata Tengah',
      icon: AlignCenter,
      onClick: () => runCommand('justifyCenter'),
    },
    {
      key: 'align-right',
      label: 'Rata Kanan',
      icon: AlignRight,
      onClick: () => runCommand('justifyRight'),
    },
    {
      key: 'align-justify',
      label: 'Rata Kanan-Kiri',
      icon: AlignJustify,
      onClick: () => runCommand('justifyFull'),
    },
    {
      key: 'clear',
      label: 'Hapus Format',
      icon: RemoveFormatting,
      onClick: () => {
        runCommand('removeFormat');
        runCommand('formatBlock', 'p');
      },
    },
  ];

  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-slate-700 dark:text-slate-300">
          {label}
        </label>
      )}

      <div
        className={`rounded-lg border bg-white dark:bg-slate-950 transition-colors focus-within:ring-2 focus-within:ring-emerald-600/30 focus-within:border-emerald-600 ${
          error
            ? 'border-red-400 dark:border-red-700'
            : 'border-slate-300 dark:border-slate-700'
        }`}
      >
        {/* Formatting Toolbar */}
        <div className="flex flex-wrap items-center gap-0.5 px-2 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 rounded-t-lg relative">
          {toolbarButtons.map((btn) => {
            const Icon = btn.icon;
            return (
              <button
                key={btn.key}
                type="button"
                disabled={disabled}
                onMouseDown={(e) => e.preventDefault()}
                onClick={btn.onClick}
                title={btn.label}
                aria-label={btn.label}
                className="p-1.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors"
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}

          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runCommand('formatBlock', 'pre')}
            title="Blok Kode / Rumus"
            aria-label="Blok Kode atau Rumus"
            className="p-1.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors"
          >
            <Code className="w-3.5 h-3.5" />
          </button>

          <div className="relative">
            <button
              type="button"
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setSymbolsOpen((prev) => !prev)}
              title="Sisipkan Simbol Matematika & Sains"
              aria-label="Sisipkan simbol"
              aria-expanded={symbolsOpen}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors"
            >
              <Sigma className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Simbol</span>
            </button>

            {symbolsOpen && (
              <div className="absolute left-0 top-full mt-1 z-20 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg grid grid-cols-4 gap-1 w-40">
                {MATH_SYMBOLS.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertSymbol(sym)}
                    className="h-8 rounded text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700 dark:hover:text-emerald-300"
                  >
                    {sym}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Editable Canvas */}
        <div className="relative">
          {showPlaceholder && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-2.5 text-sm text-slate-400 dark:text-slate-500 select-none"
            >
              {placeholder}
            </span>
          )}
          <div
            id={id}
            ref={editorRef}
            role="textbox"
            aria-multiline="true"
            aria-label={label || placeholder}
            contentEditable={!disabled}
            suppressContentEditableWarning
            onInput={emitChange}
            onBlur={() => {
              emitChange();
              onBlur?.();
            }}
            onPaste={handlePaste}
            style={{ minHeight: `${minHeight}px` }}
            className="w-full px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none overflow-y-auto max-h-80 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:border-l-3 [&_blockquote]:border-emerald-600/60 [&_blockquote]:pl-3 [&_blockquote]:italic [&_h3]:text-base [&_h3]:font-bold [&_pre]:bg-slate-100 dark:[&_pre]:bg-slate-800 [&_pre]:p-2 [&_pre]:rounded"
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
