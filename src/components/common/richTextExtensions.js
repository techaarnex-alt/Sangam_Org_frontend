import { Extension, findParentNode } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {
  TextStyle,
  Color,
  FontFamily,
  FontSize,
  LineHeight,
} from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import { CharacterCount } from '@tiptap/extensions/character-count';
import { CellSelection, selectionCell } from '@tiptap/pm/tables';

const MAX_INDENT = 6;
const INDENT_STEP_PX = 24;

export const BlockIndent = Extension.create({
  name: 'blockIndent',
  addOptions() {
    return {
      types: ['paragraph', 'heading'],
      maxIndent: MAX_INDENT,
    };
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) => {
              const dataIndent = Number.parseInt(element.getAttribute('data-indent') || '', 10);
              if (Number.isFinite(dataIndent) && dataIndent > 0) {
                return Math.min(dataIndent, this.options.maxIndent);
              }
              const ml = element.style?.marginLeft || '';
              const px = Number.parseFloat(ml);
              if (Number.isFinite(px) && px > 0) {
                return Math.min(Math.round(px / INDENT_STEP_PX), this.options.maxIndent);
              }
              return 0;
            },
            renderHTML: (attributes) => {
              const level = Number(attributes.indent) || 0;
              if (level <= 0) return {};
              return {
                'data-indent': String(level),
                style: `margin-left: ${level * INDENT_STEP_PX}px`,
              };
            },
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      increaseIndent:
        () =>
        ({ editor, state, dispatch }) => {
          if (editor.isActive('bulletList') || editor.isActive('orderedList')) {
            if (editor.can().sinkListItem('listItem')) {
              return editor.commands.sinkListItem('listItem');
            }
            return false;
          }
          const { selection, tr } = state;
          let updated = false;
          state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
            if (this.options.types.includes(node.type.name)) {
              const current = Number(node.attrs.indent) || 0;
              const next = Math.min(current + 1, this.options.maxIndent);
              if (next !== current) {
                tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
                updated = true;
              }
            }
          });
          if (updated && dispatch) dispatch(tr);
          return updated;
        },
      decreaseIndent:
        () =>
        ({ editor, state, dispatch }) => {
          if (editor.isActive('bulletList') || editor.isActive('orderedList')) {
            if (editor.can().liftListItem('listItem')) {
              return editor.commands.liftListItem('listItem');
            }
            return false;
          }
          const { selection, tr } = state;
          let updated = false;
          state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
            if (this.options.types.includes(node.type.name)) {
              const current = Number(node.attrs.indent) || 0;
              const next = Math.max(current - 1, 0);
              if (next !== current) {
                tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
                updated = true;
              }
            }
          });
          if (updated && dispatch) dispatch(tr);
          return updated;
        },
    };
  },
});

const cellExtraAttributes = {
  backgroundColor: {
    default: null,
    parseHTML: (element) => element.style?.backgroundColor || null,
    renderHTML: (attributes) =>
      attributes.backgroundColor
        ? { style: `background-color: ${attributes.backgroundColor}` }
        : {},
  },
  verticalAlign: {
    default: null,
    parseHTML: (element) =>
      element.getAttribute('data-valign') || element.style?.verticalAlign || null,
    renderHTML: (attributes) =>
      attributes.verticalAlign
        ? {
            'data-valign': attributes.verticalAlign,
            style: `vertical-align: ${attributes.verticalAlign}`,
          }
        : {},
  },
  cellAlign: {
    default: null,
    parseHTML: (element) =>
      element.getAttribute('data-align') || element.style?.textAlign || null,
    renderHTML: (attributes) =>
      attributes.cellAlign
        ? {
            'data-align': attributes.cellAlign,
            style: `text-align: ${attributes.cellAlign}`,
          }
        : {},
  },
};

export const ClinicalTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      borderStyle: {
        default: 'all',
        parseHTML: (element) => element.getAttribute('data-border-style') || 'all',
        renderHTML: (attributes) => ({
          'data-border-style': attributes.borderStyle || 'all',
        }),
      },
    };
  },
});

export const ClinicalTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...cellExtraAttributes,
    };
  },
});

export const ClinicalTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...cellExtraAttributes,
    };
  },
});

export function selectCurrentTableRow(editor) {
  if (!editor) return false;
  const $cell = selectionCell(editor.state);
  if (!$cell) return false;
  const tr = editor.state.tr.setSelection(CellSelection.rowSelection($cell));
  editor.view.dispatch(tr);
  editor.commands.focus();
  return true;
}

export function selectCurrentTableColumn(editor) {
  if (!editor) return false;
  const $cell = selectionCell(editor.state);
  if (!$cell) return false;
  const tr = editor.state.tr.setSelection(CellSelection.colSelection($cell));
  editor.view.dispatch(tr);
  editor.commands.focus();
  return true;
}

export function insertParagraphBlock(editor) {
  if (!editor) return false;
  const parentTable = findParentNode((node) => node.type.name === 'table')(
    editor.state.selection,
  );
  if (parentTable) {
    const insertPos = parentTable.pos + parentTable.node.nodeSize;
    return editor
      .chain()
      .focus()
      .insertContentAt(insertPos, { type: 'paragraph' })
      .setTextSelection(insertPos + 1)
      .run();
  }
  const { $to } = editor.state.selection;
  const afterTopPos = $to.depth >= 1 ? $to.after(1) : editor.state.doc.content.size;
  return editor
    .chain()
    .focus()
    .insertContentAt(afterTopPos, { type: 'paragraph' })
    .setTextSelection(Math.min(afterTopPos + 1, editor.state.doc.content.size))
    .run();
}

export function createClinicalExtensions(placeholderText = '') {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4] },
      link: {
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          target: '_blank',
          rel: 'noopener noreferrer nofollow',
        },
        validate: (href) => /^(?:https?:|mailto:|tel:)/i.test(String(href || '').trim()),
      },
    }),
    TextStyle,
    Color,
    FontFamily,
    FontSize,
    LineHeight.configure({ types: ['paragraph', 'heading', 'textStyle'] }),
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Subscript,
    Superscript,
    BlockIndent,
    ClinicalTable.configure({
      resizable: true,
      lastColumnResizable: true,
      allowTableNodeSelection: true,
      cellMinWidth: 48,
    }),
    TableRow,
    ClinicalTableHeader,
    ClinicalTableCell,
    CharacterCount.configure({
      limit: 32000,
    }),
  ];
}

