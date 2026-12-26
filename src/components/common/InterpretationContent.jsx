import React, { useMemo } from 'react';
import {
  escapeHtml,
  plainTextToHtml,
  sanitizeInterpretationHtml,
} from '../../utils/sanitizeHtml';
import './RichTextEditor.css';

export default function InterpretationContent({
  title = '',
  contentHtml = '',
  contentFormat = 'html',
  className = '',
  asReportBlock = false,
}) {
  const safeHtml = useMemo(() => {
    if (contentFormat === 'plain' || contentFormat === 'text') {
      return plainTextToHtml(contentHtml);
    }
    if (!contentHtml) return '';
    const trimmed = String(contentHtml).trim();
    if (!trimmed) return '';
    if (!trimmed.startsWith('<') && !/<[a-z][\s\S]*>/i.test(trimmed)) {
      return `<p>${escapeHtml(trimmed).replace(/\r?\n/g, '<br />')}</p>`;
    }
    return sanitizeInterpretationHtml(trimmed);
  }, [contentHtml, contentFormat]);

  if (!safeHtml) return null;

  return (
    <div
      className={`sangam-interpretation-html ${asReportBlock ? 'sangam-interpretation-report-mode' : ''} ${className}`.trim()}
    >
      {title ? <div className="sangam-interpretation-title">{title}</div> : null}
      <div
        className="sangam-interpretation-body"
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />
    </div>
  );
}

