import React, { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import './SessionDialog.css';

export default function SessionDialog() {
  const { sessionState, handleLogin, handleLogout, retrySession, authLoading, loginError } = useApp();
  const dialog = useRef(null);
  const interrupted = sessionState.reason === 'network';

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className="session-dialog panel" aria-labelledby="session-dialog-title"
      onCancel={(event) => event.preventDefault()}>
      <h2 id="session-dialog-title">{interrupted ? 'Connection interrupted' : 'Sign in to continue'}</h2>
      <p>{interrupted
        ? 'Your session could not be refreshed. Retry the connection to continue.'
        : 'Your session has ended. Sign in with the same account to resume your work in this tab.'}</p>
      {loginError && <p role="alert">{loginError}</p>}
      <form onSubmit={handleLogin}>
        <label>
          Username or email
          <input name="username" autoComplete="username" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <div className="session-dialog-actions">
          <button className="secondary" type="button" onClick={handleLogout}>Sign out</button>
          {interrupted && <button className="secondary" type="button" onClick={retrySession}>Retry connection</button>}
          <button type="submit" disabled={authLoading}>{authLoading ? 'Signing in...' : 'Sign in'}</button>
        </div>
      </form>
    </dialog>
  );
}
