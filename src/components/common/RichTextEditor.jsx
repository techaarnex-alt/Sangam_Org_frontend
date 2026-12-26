import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  LuAlignCenter,
  LuAlignJustify,
  LuAlignLeft,
  LuAlignRight,
  LuBold,
  LuCodeXml,
  LuEraser,
  LuHighlighter,
  LuIndentDecrease,
  LuIndentIncrease,
  LuItalic,
  LuLink,
  LuList,
  LuListOrdered,
  LuMaximize2,
  LuMinimize2,
  LuMinus,
  LuPalette,
  LuPilcrow,
  LuRedo2,
  LuStrikethrough,
  LuSubscript,
  LuSuperscript,
  LuTable,
  LuTrash2,
  LuUnderline,
  LuUndo2,
  LuUnlink,
} from 'react-icons/lu';
import {
  plainTextToHtml,
  sanitizeInterpretationHtml,
} from '../../utils/sanitizeHtml';
import {
  createClinicalExtensions,
  insertParagraphBlock,
  selectCurrentTableColumn,
  selectCurrentTableRow,
} from './richTextExtensions';
import './RichTextEditor.css';

const FONT_FAMILIES = [
  { label: 'Default Font', value: '' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Tahoma', value: 'Tahoma, Geneva, sans-serif' },
  { label: 'Trebuchet MS', value: '"Trebuchet MS", sans-serif' },
  { label: 'Courier New', value: '"Courier New", Courier, monospace' },
];

const FONT_SIZES = [
  { label: 'Default Size', value: '' },
  '10px',
  '11px',
  '12px',
  '13px',
  '14px',
  '16px',
  '18px',
  '20px',
  '24px',
  '28px',
];

const LINE_HEIGHTS = [
  { label: 'Line Height', value: '' },
  { label: '1.0', value: '1' },
  { label: '1.15', value: '1.15' },
  { label: '1.35', value: '1.35' },
  { label: '1.5', value: '1.5' },
  { label: '1.75', value: '1.75' },
  { label: '2.0', value: '2' },
];

const TEXT_COLORS = ['#111827', '#253A58', '#1E3A8A', '#9B2736', '#0F766E', '#B45309', '#DC2626', '#4B5563'];
const HIGHLIGHT_COLORS = ['#FEF08A', '#BBF7D0', '#BAE6FD', '#FECDD3', '#E9D5FF', '#FDE68A', '#F3F4F6'];
const CELL_BG_COLORS = ['#F8FAFC', '#EFF6FF', '#F0FDF4', '#FEFCE8', '#FEF2F2', '#F3F4F6', '#E2E8F0'];

function normalizeInputToHtml(value) {
  if (value == null) return '';
  const raw = String(value);
  if (!raw.trim()) return '';
  if (!raw.trim().startsWith('<') && !/<[a-z][\s\S]*>/i.test(raw)) {
    return plainTextToHtml(raw);
  }
  return sanitizeInterpretationHtml(raw);
}

function getCurrentBlockTag(editor) {
  if (!editor) return 'p';
  for (const level of [1, 2, 3, 4]) {
    if (editor.isActive('heading', { level })) return `h${level}`;
  }
  return 'p';
}

export default function RichTextEditor({
  value = '',
  onChange,
  readOnly = false,
  disabled = false,
  placeholder = 'Enter clinical interpretation, observations, or formatted tables…',
  validationMessage = '',
  helperText = '',
  minHeight = 200,
  externalSyncKey = 0,
  ariaLabel = 'Rich text interpretation editor',
}) {
  const editorId = useId();
  const isLocked = Boolean(readOnly || disabled);
  const initialHtml = useMemo(() => normalizeInputToHtml(value), []); // initial mount only
  const lastEmittedRef = useRef(initialHtml);
  const prevSyncKeyRef = useRef(externalSyncKey);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [selectionTick, setSelectionTick] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [tableHover, setTableHover] = useState({ rows: 3, cols: 3 });
  const [tableWithHeader, setTableWithHeader] = useState(true);
  const [showLinkBox, setShowLinkBox] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  const [showSourceModal, setShowSourceModal] = useState(false);
  const [sourceDraft, setSourceDraft] = useState('');
  const [textColor, setTextColor] = useState('#111827');
  const [highlightColor, setHighlightColor] = useState('#FEF08A');
  const [cellBgColor, setCellBgColor] = useState('#F8FAFC');

  const extensions = useMemo(() => createClinicalExtensions(placeholder), [placeholder]);

  const editor = useEditor({
    extensions,
    content: initialHtml || '<p></p>',
    editable: !isLocked,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: 'sangam-rte-content sangam-interpretation-html',
        'aria-label': ariaLabel,
        'data-placeholder': placeholder,
      },
    },
    onUpdate: ({ editor: instance }) => {
      const sanitized = sanitizeInterpretationHtml(instance.getHTML());
      const effective = sanitized === '<p></p>' ? '' : sanitized;
      lastEmittedRef.current = effective;
      if (typeof onChangeRef.current === 'function') {
        onChangeRef.current(effective);
      }
    },
    onSelectionUpdate: () => {
      setSelectionTick((n) => n + 1);
    },
    onTransaction: () => {
      setSelectionTick((n) => n + 1);
    },
  });

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(!isLocked);
  }, [editor, isLocked]);

  // Synchronize external value safely without disturbing active typing cursor.
  useEffect(() => {
    const syncBumped = externalSyncKey !== prevSyncKeyRef.current;
    prevSyncKeyRef.current = externalSyncKey;
    if (!editor || editor.isDestroyed) return;
    const normalizedIncoming = normalizeInputToHtml(value);
    const currentSanitized = sanitizeInterpretationHtml(editor.getHTML());
    const currentEffective = currentSanitized === '<p></p>' ? '' : currentSanitized;
    if (normalizedIncoming === currentEffective) {
      lastEmittedRef.current = normalizedIncoming;
      return;
    }
    // Never overwrite actively focused editor unless externalSyncKey explicitly changed.
    if (editor.isFocused && !syncBumped) return;
    lastEmittedRef.current = normalizedIncoming;
    editor.commands.setContent(normalizedIncoming || '<p></p>', { emitUpdate: false });
  }, [editor, value, externalSyncKey]);

  useEffect(() => {
    if (!isFullscreen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  const inTable = editor ? editor.isActive('table') : false;
  const wordCount = editor?.storage?.characterCount?.words?.() ?? 0;
  const charCount = editor?.storage?.characterCount?.characters?.() ?? 0;
  const activeTextStyle = editor?.getAttributes('textStyle') || {};
  const activeHeadingOrPara = editor?.isActive('heading')
    ? editor.getAttributes('heading')
    : editor?.getAttributes('paragraph') || {};
  const activeTableAttrs = editor?.getAttributes('table') || {};
  const activeCellAttrs = editor?.isActive('tableHeader')
    ? editor.getAttributes('tableHeader')
    : editor?.getAttributes('tableCell') || {};

  const applyHeadingOrParagraph = (target) => {
    if (!editor || isLocked) return;
    if (target === 'p') {
      editor.chain().focus().setParagraph().run();
      return;
    }
    const level = Number(target.replace('h', ''));
    editor.chain().focus().toggleHeading({ level }).run();
  };

  const applyLineHeight = (lh) => {
    if (!editor || isLocked) return;
    if (!lh) {
      editor.chain().focus().unsetLineHeight().run();
      return;
    }
    editor.chain().focus().setLineHeight(lh).run();
  };

  const openLinkEditor = () => {
    if (!editor || isLocked) return;
    const currentHref = editor.getAttributes('link')?.href || '';
    setLinkUrl(currentHref);
    setLinkError('');
    setShowLinkBox((prev) => !prev);
  };

  const saveLink = () => {
    if (!editor || isLocked) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
      setShowLinkBox(false);
      return;
    }
    if (!/^(?:https?:|mailto:|tel:)/i.test(trimmed)) {
      setLinkError('Only http://, https://, mailto:, or tel: links are permitted.');
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run();
    setShowLinkBox(false);
    setLinkError('');
  };

  const openSourceModal = () => {
    if (!editor) return;
    const html = sanitizeInterpretationHtml(editor.getHTML());
    setSourceDraft(html);
    setShowSourceModal(true);
  };

  const applySourceHtml = () => {
    if (!editor || isLocked) {
      setShowSourceModal(false);
      return;
    }
    const clean = sanitizeInterpretationHtml(sourceDraft);
    lastEmittedRef.current = clean === '<p></p>' ? '' : clean;
    editor.commands.setContent(clean || '<p></p>', { emitUpdate: false });
    if (typeof onChangeRef.current === 'function') {
      onChangeRef.current(lastEmittedRef.current);
    }
    setShowSourceModal(false);
  };

  const insertCustomTable = (rows, cols) => {
    if (!editor || isLocked) return;
    editor
      .chain()
      .focus()
      .insertTable({ rows, cols, withHeaderRow: tableWithHeader })
      .run();
    setShowTablePicker(false);
  };

  const setCellAlignment = (align) => {
    if (!editor || isLocked || !inTable) return;
    editor.chain().focus().setTextAlign(align).setCellAttribute('cellAlign', align).run();
  };

  const setCellVerticalAlignment = (valign) => {
    if (!editor || isLocked || !inTable) return;
    editor.chain().focus().setCellAttribute('verticalAlign', valign).run();
  };

  const setCellBackground = (color) => {
    if (!editor || isLocked || !inTable) return;
    editor.chain().focus().setCellAttribute('backgroundColor', color || null).run();
    if (color) setCellBgColor(color);
  };

  const setTableBorders = (preset) => {
    if (!editor || isLocked || !inTable) return;
    editor.chain().focus().updateAttributes('table', { borderStyle: preset }).run();
  };

  return (
    <div
      className={`sangam-rte ${isFullscreen ? 'sangam-rte-fullscreen' : ''} ${
        isLocked ? 'sangam-rte-locked' : ''
      } ${validationMessage ? 'sangam-rte-invalid' : ''}`}
      data-selection-tick={selectionTick}
    >
      {/* Top Quick Action Bar + Formatting Toolbar */}
      {!readOnly && (
        <div className="sangam-rte-toolbar" role="toolbar" aria-label="Formatting toolbar">
          {/* Primary Structured Actions */}
          <div className="sangam-rte-group sangam-rte-primary-actions">
            <button
              type="button"
              className="sangam-rte-action-btn"
              disabled={isLocked || !editor}
              onClick={() => insertParagraphBlock(editor)}
              title="Add Paragraph block"
            >
              <LuPilcrow /> <span>Add Paragraph</span>
            </button>
            <div className="sangam-rte-dropdown-anchor">
              <button
                type="button"
                className="sangam-rte-action-btn"
                disabled={isLocked || !editor}
                onClick={() => setShowTablePicker((v) => !v)}
                title="Add Table"
              >
                <LuTable /> <span>Add Table</span>
              </button>
              {showTablePicker && (
                <div className="sangam-rte-popover sangam-rte-table-picker" role="dialog" aria-label="Insert Table">
                  <div className="sangam-rte-popover-head">
                    <strong>
                      Insert Table ({tableHover.rows} × {tableHover.cols})
                    </strong>
                    <label className="sangam-rte-check-inline">
                      <input
                        type="checkbox"
                        checked={tableWithHeader}
                        onChange={(e) => setTableWithHeader(e.target.checked)}
                      />
                      <span>Header row</span>
                    </label>
                  </div>
                  <div className="sangam-rte-grid" onMouseLeave={() => setTableHover({ rows: 3, cols: 3 })}>
                    {Array.from({ length: 8 }, (_, rIdx) => (
                      <div key={rIdx} className="sangam-rte-grid-row">
                        {Array.from({ length: 8 }, (_, cIdx) => {
                          const r = rIdx + 1;
                          const c = cIdx + 1;
                          const active = r <= tableHover.rows && c <= tableHover.cols;
                          return (
                            <button
                              key={c}
                              type="button"
                              className={`sangam-rte-grid-cell ${active ? 'active' : ''}`}
                              onMouseEnter={() => setTableHover({ rows: r, cols: c })}
                              onClick={() => insertCustomTable(r, c)}
                              aria-label={`${r} rows by ${c} columns`}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                  <div className="sangam-rte-popover-foot">
                    <button
                      type="button"
                      className="secondary small"
                      onClick={() => insertCustomTable(3, 3)}
                    >
                      Quick 3×3
                    </button>
                    <button
                      type="button"
                      className="secondary small"
                      onClick={() => setShowTablePicker(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <span className="sangam-rte-sep" />

          {/* History */}
          <div className="sangam-rte-group">
            <button
              type="button"
              className="sangam-rte-btn"
              disabled={isLocked || !editor?.can().undo()}
              onClick={() => editor?.chain().focus().undo().run()}
              title="Undo"
              aria-label="Undo"
            >
              <LuUndo2 />
            </button>
            <button
              type="button"
              className="sangam-rte-btn"
              disabled={isLocked || !editor?.can().redo()}
              onClick={() => editor?.chain().focus().redo().run()}
              title="Redo"
              aria-label="Redo"
            >
              <LuRedo2 />
            </button>
          </div>

          <span className="sangam-rte-sep" />

          {/* Blocks, Fonts, Sizes */}
          <div className="sangam-rte-group">
            <select
              className="sangam-rte-select"
              aria-label="Block format"
              disabled={isLocked || !editor}
              value={getCurrentBlockTag(editor)}
              onChange={(e) => applyHeadingOrParagraph(e.target.value)}
            >
              <option value="p">Paragraph</option>
              <option value="h1">Heading 1</option>
              <option value="h2">Heading 2</option>
              <option value="h3">Heading 3</option>
              <option value="h4">Heading 4</option>
            </select>

            <select
              className="sangam-rte-select"
              aria-label="Font family"
              disabled={isLocked || !editor}
              value={activeTextStyle.fontFamily || ''}
              onChange={(e) =>
                e.target.value
                  ? editor.chain().focus().setFontFamily(e.target.value).run()
                  : editor.chain().focus().unsetFontFamily().run()
              }
            >
              {FONT_FAMILIES.map((font) => (
                <option key={font.label} value={font.value}>
                  {font.label}
                </option>
              ))}
            </select>

            <select
              className="sangam-rte-select sangam-rte-select-sm"
              aria-label="Font size"
              disabled={isLocked || !editor}
              value={activeTextStyle.fontSize || ''}
              onChange={(e) =>
                e.target.value
                  ? editor.chain().focus().setFontSize(e.target.value).run()
                  : editor.chain().focus().unsetFontSize().run()
              }
            >
              {FONT_SIZES.map((sz) =>
                typeof sz === 'string' ? (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ) : (
                  <option key={sz.label} value={sz.value}>
                    {sz.label}
                  </option>
                ),
              )}
            </select>

            <select
              className="sangam-rte-select sangam-rte-select-sm"
              aria-label="Line height"
              disabled={isLocked || !editor}
              value={activeHeadingOrPara.lineHeight || activeTextStyle.lineHeight || ''}
              onChange={(e) => applyLineHeight(e.target.value)}
            >
              {LINE_HEIGHTS.map((lh) => (
                <option key={lh.label} value={lh.value}>
                  {lh.label}
                </option>
              ))}
            </select>
          </div>

          <span className="sangam-rte-sep" />

          {/* Inline Text Marks */}
          <div className="sangam-rte-group">
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive('bold') ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().toggleBold().run()}
              title="Bold"
              aria-label="Bold"
            >
              <LuBold />
            </button>
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive('italic') ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              title="Italic"
              aria-label="Italic"
            >
              <LuItalic />
            </button>
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive('underline') ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
              title="Underline"
              aria-label="Underline"
            >
              <LuUnderline />
            </button>
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive('strike') ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().toggleStrike().run()}
              title="Strikethrough"
              aria-label="Strikethrough"
            >
              <LuStrikethrough />
            </button>
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive('subscript') ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().toggleSubscript().run()}
              title="Subscript"
              aria-label="Subscript"
            >
              <LuSubscript />
            </button>
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive('superscript') ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().toggleSuperscript().run()}
              title="Superscript"
              aria-label="Superscript"
            >
              <LuSuperscript />
            </button>
          </div>

          <span className="sangam-rte-sep" />

          {/* Colors & Highlighting */}
          <div className="sangam-rte-group sangam-rte-color-group">
            <label className="sangam-rte-color-control" title="Text color">
              <LuPalette />
              <input
                type="color"
                aria-label="Text color"
                disabled={isLocked || !editor}
                value={activeTextStyle.color || textColor}
                onChange={(e) => {
                  setTextColor(e.target.value);
                  editor?.chain().focus().setColor(e.target.value).run();
                }}
              />
            </label>
            <div className="sangam-rte-swatches" aria-label="Text color presets">
              {TEXT_COLORS.slice(0, 4).map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className="sangam-rte-swatch"
                  style={{ '--rte-swatch-color': hex }}
                  disabled={isLocked || !editor}
                  onClick={() => {
                    setTextColor(hex);
                    editor?.chain().focus().setColor(hex).run();
                  }}
                  title={`Text color ${hex}`}
                />
              ))}
            </div>
            <button
              type="button"
              className="sangam-rte-btn sangam-rte-btn-text"
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().unsetColor().run()}
              title="Remove text color"
              aria-label="Remove text color"
            >
              ×A
            </button>

            <label className="sangam-rte-color-control" title="Highlight color">
              <LuHighlighter />
              <input
                type="color"
                aria-label="Highlight color"
                disabled={isLocked || !editor}
                value={highlightColor}
                onChange={(e) => {
                  setHighlightColor(e.target.value);
                  editor?.chain().focus().setHighlight({ color: e.target.value }).run();
                }}
              />
            </label>
            <div className="sangam-rte-swatches" aria-label="Highlight presets">
              {HIGHLIGHT_COLORS.slice(0, 3).map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className="sangam-rte-swatch"
                  style={{ '--rte-swatch-color': hex }}
                  disabled={isLocked || !editor}
                  onClick={() => {
                    setHighlightColor(hex);
                    editor?.chain().focus().setHighlight({ color: hex }).run();
                  }}
                  title={`Highlight ${hex}`}
                />
              ))}
            </div>
            <button
              type="button"
              className="sangam-rte-btn sangam-rte-btn-text"
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().unsetHighlight().run()}
              title="Remove highlight"
              aria-label="Remove highlight"
            >
              ×H
            </button>
          </div>

          <span className="sangam-rte-sep" />

          {/* Alignment & Lists & Indent */}
          <div className="sangam-rte-group">
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive({ textAlign: 'left' }) ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().setTextAlign('left').run()}
              title="Align Left"
              aria-label="Align Left"
            >
              <LuAlignLeft />
            </button>
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive({ textAlign: 'center' }) ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().setTextAlign('center').run()}
              title="Align Center"
              aria-label="Align Center"
            >
              <LuAlignCenter />
            </button>
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive({ textAlign: 'right' }) ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().setTextAlign('right').run()}
              title="Align Right"
              aria-label="Align Right"
            >
              <LuAlignRight />
            </button>
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive({ textAlign: 'justify' }) ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().setTextAlign('justify').run()}
              title="Justify"
              aria-label="Justify"
            >
              <LuAlignJustify />
            </button>
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive('bulletList') ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
              title="Bullet list"
              aria-label="Bullet list"
            >
              <LuList />
            </button>
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive('orderedList') ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
              title="Numbered list"
              aria-label="Numbered list"
            >
              <LuListOrdered />
            </button>
            <button
              type="button"
              className="sangam-rte-btn"
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().decreaseIndent().run()}
              title="Decrease indent"
              aria-label="Decrease indent"
            >
              <LuIndentDecrease />
            </button>
            <button
              type="button"
              className="sangam-rte-btn"
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().increaseIndent().run()}
              title="Increase indent"
              aria-label="Increase indent"
            >
              <LuIndentIncrease />
            </button>
            <button
              type="button"
              className="sangam-rte-btn"
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().setHorizontalRule().run()}
              title="Horizontal line"
              aria-label="Horizontal line"
            >
              <LuMinus />
            </button>
          </div>

          <span className="sangam-rte-sep" />

          {/* Links, Clear Formatting, HTML Source, Fullscreen */}
          <div className="sangam-rte-group sangam-rte-dropdown-anchor">
            <button
              type="button"
              className={`sangam-rte-btn ${editor?.isActive('link') ? 'active' : ''}`}
              disabled={isLocked || !editor}
              onClick={openLinkEditor}
              title={editor?.isActive('link') ? 'Edit hyperlink' : 'Insert hyperlink'}
              aria-label="Hyperlink"
            >
              <LuLink />
            </button>
            <button
              type="button"
              className="sangam-rte-btn"
              disabled={isLocked || !editor?.isActive('link')}
              onClick={() => editor?.chain().focus().unsetLink().run()}
              title="Remove hyperlink"
              aria-label="Remove hyperlink"
            >
              <LuUnlink />
            </button>
            {showLinkBox && (
              <div className="sangam-rte-popover sangam-rte-link-popover" role="dialog" aria-label="Hyperlink URL">
                <label htmlFor={`${editorId}-link`}>Link URL (https://, mailto:, tel:)</label>
                <div className="sangam-rte-link-row">
                  <input
                    id={`${editorId}-link`}
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://example.org"
                  />
                  <button type="button" className="small" onClick={saveLink}>
                    Apply
                  </button>
                  <button
                    type="button"
                    className="secondary small"
                    onClick={() => setShowLinkBox(false)}
                  >
                    Close
                  </button>
                </div>
                {linkError && <p className="sangam-rte-popover-err">{linkError}</p>}
              </div>
            )}

            <button
              type="button"
              className="sangam-rte-btn"
              disabled={isLocked || !editor}
              onClick={() => editor?.chain().focus().unsetAllMarks().clearNodes().run()}
              title="Clear formatting"
              aria-label="Clear formatting"
            >
              <LuEraser />
            </button>
            <button
              type="button"
              className="sangam-rte-btn"
              disabled={!editor}
              onClick={openSourceModal}
              title="Edit sanitized HTML source"
              aria-label="HTML source"
            >
              <LuCodeXml />
            </button>
            <button
              type="button"
              className={`sangam-rte-btn ${isFullscreen ? 'active' : ''}`}
              onClick={() => setIsFullscreen((v) => !v)}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen editor'}
              aria-label="Fullscreen"
            >
              {isFullscreen ? <LuMinimize2 /> : <LuMaximize2 />}
            </button>
          </div>
        </div>
      )}

      {/* Contextual Table Operations Bar */}
      {!readOnly && (
        <div
          className={`sangam-rte-tablebar ${inTable ? 'in-table' : ''}`}
          role="toolbar"
          aria-label="Table controls"
        >
          <span className="sangam-rte-tablebar-label">Table:</span>
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable}
            onClick={() => selectCurrentTableRow(editor)}
            title="Select entire row"
          >
            Select Row
          </button>
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable}
            onClick={() => selectCurrentTableColumn(editor)}
            title="Select entire column"
          >
            Select Col
          </button>
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable || !editor?.can().addRowBefore()}
            onClick={() => editor?.chain().focus().addRowBefore().run()}
            title="Add row above"
          >
            +Row Above
          </button>
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable || !editor?.can().addRowAfter()}
            onClick={() => editor?.chain().focus().addRowAfter().run()}
            title="Add row below"
          >
            +Row Below
          </button>
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable || !editor?.can().deleteRow()}
            onClick={() => editor?.chain().focus().deleteRow().run()}
            title="Delete row"
          >
            -Row
          </button>
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable || !editor?.can().addColumnBefore()}
            onClick={() => editor?.chain().focus().addColumnBefore().run()}
            title="Add column before"
          >
            +Col Before
          </button>
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable || !editor?.can().addColumnAfter()}
            onClick={() => editor?.chain().focus().addColumnAfter().run()}
            title="Add column after"
          >
            +Col After
          </button>
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable || !editor?.can().deleteColumn()}
            onClick={() => editor?.chain().focus().deleteColumn().run()}
            title="Delete column"
          >
            -Col
          </button>
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable || !editor?.can().mergeCells()}
            onClick={() => editor?.chain().focus().mergeCells().run()}
            title="Merge selected cells"
          >
            Merge
          </button>
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable || !editor?.can().splitCell()}
            onClick={() => editor?.chain().focus().splitCell().run()}
            title="Split merged cell"
          >
            Split
          </button>
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable || !editor?.can().toggleHeaderRow()}
            onClick={() => editor?.chain().focus().toggleHeaderRow().run()}
            title="Toggle header row"
          >
            Header Row
          </button>
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable || !editor?.can().toggleHeaderColumn()}
            onClick={() => editor?.chain().focus().toggleHeaderColumn().run()}
            title="Toggle header column"
          >
            Header Col
          </button>

          <select
            className="sangam-rte-select sangam-rte-select-sm"
            aria-label="Cell horizontal alignment"
            disabled={isLocked || !inTable}
            value={activeCellAttrs.cellAlign || ''}
            onChange={(e) => e.target.value && setCellAlignment(e.target.value)}
          >
            <option value="">Cell Align</option>
            <option value="left">Left</option>
            <option value="center">Center</option>
            <option value="right">Right</option>
          </select>

          <select
            className="sangam-rte-select sangam-rte-select-sm"
            aria-label="Cell vertical alignment"
            disabled={isLocked || !inTable}
            value={activeCellAttrs.verticalAlign || ''}
            onChange={(e) => setCellVerticalAlignment(e.target.value || null)}
          >
            <option value="">V-Align</option>
            <option value="top">Top</option>
            <option value="middle">Middle</option>
            <option value="bottom">Bottom</option>
          </select>

          <label className="sangam-rte-cell-bg" title="Cell background color">
            <span>Cell Bg</span>
            <input
              type="color"
              aria-label="Cell background color"
              disabled={isLocked || !inTable}
              value={cellBgColor}
              onChange={(e) => setCellBackground(e.target.value)}
            />
          </label>
          {CELL_BG_COLORS.slice(0, 3).map((hex) => (
            <button
              key={hex}
              type="button"
              className="sangam-rte-swatch"
              style={{ '--rte-swatch-color': hex }}
              disabled={isLocked || !inTable}
              onClick={() => setCellBackground(hex)}
              title={`Cell background ${hex}`}
            />
          ))}
          <button
            type="button"
            className="sangam-rte-mini-btn"
            disabled={isLocked || !inTable}
            onClick={() => setCellBackground(null)}
            title="Clear cell background"
          >
            Clear Bg
          </button>

          <select
            className="sangam-rte-select sangam-rte-select-sm"
            aria-label="Table border style"
            disabled={isLocked || !inTable}
            value={activeTableAttrs.borderStyle || 'all'}
            onChange={(e) => setTableBorders(e.target.value)}
          >
            <option value="all">All Borders</option>
            <option value="horizontal">Horizontal Only</option>
            <option value="minimal">Header + Bottom</option>
            <option value="none">Borderless</option>
          </select>

          <button
            type="button"
            className="sangam-rte-mini-btn sangam-rte-danger"
            disabled={isLocked || !inTable || !editor?.can().deleteTable()}
            onClick={() => editor?.chain().focus().deleteTable().run()}
            title="Delete entire table"
          >
            <LuTrash2 /> Delete Table
          </button>
        </div>
      )}

      {/* Editable Surface */}
      <div
        className="sangam-rte-surface"
        style={{ '--rte-min-height': `${minHeight}px` }}
      >
        <EditorContent editor={editor} />
      </div>

      {/* Footer Status Bar */}
      <div className="sangam-rte-footer">
        <div className="sangam-rte-footer-left">
          {validationMessage ? (
            <span className="sangam-rte-error">{validationMessage}</span>
          ) : helperText ? (
            <span className="sangam-rte-helper">{helperText}</span>
          ) : (
            <span className="sangam-rte-helper">
              Supports paragraphs, headings, lists, colors, formatted copy-paste & resizable clinical tables.
            </span>
          )}
        </div>
        <div className="sangam-rte-wordcount">
          {wordCount} {wordCount === 1 ? 'word' : 'words'} · {charCount} chars
        </div>
      </div>

      {/* HTML Source Dialog */}
      {showSourceModal && (
        <div className="sangam-modal-backdrop sangam-rte-source-backdrop" role="dialog" aria-modal="true" aria-label="Edit HTML Source">
          <div className="sangam-rte-source-modal">
            <div className="sangam-rte-source-head">
              <h3>HTML Source {isLocked ? '(Read-Only)' : '(Sanitized on Apply)'}</h3>
              <button type="button" className="secondary small" onClick={() => setShowSourceModal(false)}>
                Close
              </button>
            </div>
            <textarea
              value={sourceDraft}
              readOnly={isLocked}
              onChange={(e) => setSourceDraft(e.target.value)}
              rows={14}
              aria-label="HTML source code"
            />
            <div className="sangam-rte-source-foot">
              <small>Unsafe scripts, iframes, event handlers, and unapproved attributes are stripped automatically.</small>
              <div>
                <button type="button" className="secondary" onClick={() => setShowSourceModal(false)}>
                  Cancel
                </button>
                {!isLocked && (
                  <button type="button" onClick={applySourceHtml}>
                    Apply Sanitized HTML
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
