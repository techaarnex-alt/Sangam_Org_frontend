import React from 'react';

export default function FormulaLoader({ label, centered = false }) {
  return (
    <span className={centered ? 'formula-loader-area' : 'formula-loader-inline'} role="status" aria-label={label}>
      <span className="formula-loader-spinner" aria-hidden="true" />
    </span>
  );
}
