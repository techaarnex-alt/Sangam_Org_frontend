import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { LuTriangleAlert } from 'react-icons/lu';
import './Toast.css';

export function isFormulaInput(test, tests) {
  return tests.some(row => {
    if (test.reportItemId && (row.calculation?.dependencyIssues?.some(issue =>
      issue.blankSourceId === test.reportItemId) ||
      Object.values(row.calculation?.sourceIds || {}).includes(test.reportItemId))) return true;
    return row.formulaSnapshot?.bindings?.some(binding => {
      if (binding.constant != null || binding.sourceType === 'required-measurement') return false;
      if (binding.sourceType === 'master') return test.testId && binding.masterTestId === test.testId;
      if (!test.parameterDefId || binding.parameterId !== test.parameterDefId) return false;
      return binding.sourceType === 'cross-service'
        ? binding.sourceTestId === test.bookableTestId
        : row.bookedServiceId === test.bookedServiceId;
    });
  });
}

// Use the top layer so the warning stays accessible above the Edit Report dialog.
export function confirmPartialReport(missing) {
  const toast = document.createElement('dialog');
  toast.className = 'toast toast-warning partial-confirm';
  toast.setAttribute('role', 'alertdialog');
  toast.setAttribute('aria-labelledby', 'partial-confirm-title');
  toast.setAttribute('aria-describedby', 'partial-confirm-description');
  document.body.appendChild(toast);
  const root = createRoot(toast);

  return new Promise(resolve => {
    toast.onclose = () => {
      root.unmount();
      toast.remove();
      resolve(toast.returnValue === 'confirm');
    };
    flushSync(() => root.render(
      <>
        <div className="toast-icon"><LuTriangleAlert aria-hidden="true" size={19} /></div>
        <div className="toast-body">
          <div className="toast-title" id="partial-confirm-title">Finalise partial report?</div>
          <div className="toast-message" id="partial-confirm-description">
            {missing.length} {missing.length === 1 ? 'result is' : 'results are'} missing.
            The report will omit these results and any calculations that depend on them.
          </div>
          <ul tabIndex={0} aria-label="Missing results">
            {missing.map((test, index) => <li key={test.reportItemId || index}>{test.name}</li>)}
          </ul>
          <div className="partial-confirm-actions">
            <button type="button" className="secondary small" onClick={() => toast.close()}>Cancel</button>
            <button type="button" className="small" onClick={() => toast.close('confirm')}>Finalise partial report</button>
          </div>
        </div>
      </>
    ));
    toast.showModal();
    toast.querySelector('button').focus();
  });
}
