import React from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import './Toast.css';

const icons = {
  success: 'M5 12l4 4L19 6',
  info: 'M12 11v6 M12 7h.01',
  warning: 'M12 6v7 M12 17h.01',
  error: 'M7 7l10 10 M17 7L7 17',
};

function Icon({ path }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} />
    </svg>
  );
}

export default function Toast() {
  const { notice, setNotice } = useApp();

  if (!notice) return null;

  const noticeTitle =
    typeof notice === 'object' && notice !== null ? notice.title : '';
  const noticeText =
    typeof notice === 'object' && notice !== null
      ? notice.message
      : String(notice || '');
  const noticeType =
    typeof notice === 'object' && notice !== null
      ? notice.type || 'success'
      : String(notice).startsWith('⚠')
      ? 'warning'
      : 'info';

  const toastElement = (
    <div
      className={`toast toast-${noticeType}`}
      role="status"
      aria-live="polite"
    >
      <div className="toast-icon">
        <Icon path={icons[noticeType] || icons.info} />
      </div>
      <div className="toast-body">
        {noticeTitle && <div className="toast-title">{noticeTitle}</div>}
        <div className="toast-message">{noticeText}</div>
      </div>
      <button
        type="button" className="toast-close icon-button"
        onClick={() => setNotice('')}
        aria-label="Close notification"
        title="Dismiss"
      >
        <Icon path={icons.error} />
      </button>
    </div>
  );

  return createPortal(toastElement, document.body);
}
