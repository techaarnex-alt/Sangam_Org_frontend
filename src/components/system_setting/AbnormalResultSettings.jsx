import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { abnormalPresentation, abnormalTestNameStyle, publishClinicalConfigurationChange } from '../../utils/abnormalPresentation';

const choices = {
  fontFamily: ['Arial Black', 'Arial', 'Times New Roman', 'Verdana'],
  fontWeight: [400, 500, 600, 700, 800, 900],
  position: ['before', 'after'],
};

const previewSurfaces = {
  showEntry: 'Result Entry',
  showPreview: 'Draft report',
  showFinal: 'Final report',
};

function PreviewValue({ value, flag, config, surface }) {
  const preview = abnormalPresentation(flag, config, surface);
  const marker = preview && <span style={preview.flagStyle}>{preview.label}</span>;
  return (
    <span className="abnormal-preview-value">
      {preview?.before && marker}
      <span style={preview?.valueStyle}>{value}</span>
      {preview && !preview.before && marker}
    </span>
  );
}

export default function AbnormalResultSettings({ canApprove }) {
  const [config, setConfig] = useState(null);
  const [surface, setSurface] = useState('showFinal');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let current = true;
    api.getAbnormalSettings().then((data) => { if (current) setConfig(data); })
      .catch((error) => { if (current) setMessage({ type: 'error', text: error.message }); });
    return () => { current = false; };
  }, []);

  async function run(action) {
    setBusy(true);
    setMessage(null);
    try {
      const { version, ...settings } = config;
      if (action === 'preview') {
        await api.previewAbnormalSettings({ settings });
        setMessage({ type: 'success', text: 'Preview settings validated.' });
      } else {
        const next = action === 'restore'
          ? await api.restoreAbnormalSettings({ version, reason })
          : await api.saveAbnormalSettings({ version, reason, settings });
        setConfig(next);
        publishClinicalConfigurationChange();
        setReason('');
        setMessage({ type: 'success', text: action === 'restore' ? 'Default settings restored.' : 'Approved settings saved.' });
      }
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  function field(key, label) {
    const value = config[key];
    const update = (next) => setConfig((current) => ({ ...current, [key]: next }));
    if (typeof value === 'boolean') {
      return (
        <label className="abnormal-setting-toggle">
          <input type="checkbox" checked={value} onChange={(event) => update(event.target.checked)} />
          <span>{label}</span>
        </label>
      );
    }

    return (
      <label className="abnormal-setting-field">
        <span>{label}</span>
        {choices[key] ? (
          <select value={value} onChange={(event) => update(key === 'fontWeight' ? Number(event.target.value) : event.target.value)}>
            {choices[key].map((choice) => (
              <option key={choice} value={choice}>{key === 'position' ? choice + ' result' : choice}</option>
            ))}
          </select>
        ) : key.endsWith('Color') ? (
          <span className="abnormal-color-control">
            <input type="color" value={value} onChange={(event) => update(event.target.value)} />
            <span>{value.toUpperCase()}</span>
          </span>
        ) : key === 'fontSize' ? (
          <input type="number" min="8" max="14" placeholder="Report default" value={value ?? ''}
            onChange={(event) => update(event.target.value === '' ? null : Number(event.target.value))} />
        ) : (
          <input maxLength={8} value={value} onChange={(event) => update(event.target.value)} />
        )}
      </label>
    );
  }

  const hasReason = reason.trim().length >= 3;

  return (
    <section className="settings-card abnormal-settings">
      <header className="settings-card-head abnormal-settings-header">
        <h2>Abnormal result settings</h2>
        {config && <span className="abnormal-settings-version">Approved version {config.version}</span>}
      </header>
      {!config && !message && <p role="status">Loading settingsÃ¢â‚¬Â¦</p>}
      {config && (
        <>
          <div className="abnormal-settings-grid">
            <fieldset disabled={busy || !canApprove}>
              <legend>Flag display</legend>
              {field('enabled', 'Enable automatic flagging')}
              <div className="abnormal-field-grid">
                {field('highLabel', 'High label')}
                {field('lowLabel', 'Low label')}
                {field('highColor', 'High color in Result Entry')}
                {field('lowColor', 'Low color in Result Entry')}
                {field('position', 'Flag position')}
              </div>
              <div className="abnormal-switch-group" role="group" aria-label="Show flags in">
                {field('showEntry', 'Show in Result Entry')}
                {field('showPreview', 'Show in draft reports')}
                {field('showFinal', 'Show in finalized reports')}
              </div>
            </fieldset>
            <fieldset disabled={busy || !canApprove}>
              <legend>Report formatting</legend>
              <div className="abnormal-field-grid">
                {field('fontFamily', 'Font family')}
                {field('fontWeight', 'Font weight')}
                {field('fontSize', 'Font size (px)')}
                {field('resultColor', 'Result color')}
                {field('flagColor', 'Flag color')}
              </div>
              <div className="abnormal-switch-group" role="group" aria-label="Formatting options">
                {field('bold', 'Bold')}
                {field('highlightTestName', 'Format test name for abnormal results')}
                {field('formatValue', 'Format result value')}
                {field('formatFlag', 'Format flag')}
              </div>
            </fieldset>
          </div>

          <section className="abnormal-settings-preview" aria-labelledby="abnormal-preview-heading">
            <div className="abnormal-preview-header">
              <h3 id="abnormal-preview-heading">Live preview</h3>
              <label className="abnormal-setting-field">

                <select aria-label="Preview surface" value={surface} onChange={(event) => setSurface(event.target.value)}>
                  {Object.entries(previewSurfaces).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
            </div>
            <dl className="abnormal-preview-samples">
              <div><dt><span style={surface !== 'showEntry' ? abnormalTestNameStyle('L', config) : undefined}>Hemoglobin</span></dt><dd><PreviewValue value="10.5" flag="L" config={config} surface={surface} /></dd></div>
              <div><dt><span style={surface !== 'showEntry' ? abnormalTestNameStyle('H', config) : undefined}>WBC count</span></dt><dd><PreviewValue value="15,000" flag="H" config={config} surface={surface} /></dd></div>
              <div><dt>Normal result</dt><dd>13.8</dd></div>
            </dl>
          </section>

          {canApprove && (
            <div className="abnormal-settings-footer">
              <label className="abnormal-setting-field">
                <span>Change reason</span>
                <input value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)} />
              </label>
              <div className="abnormal-settings-actions">
                <button type="button" className="secondary" disabled={busy || !hasReason} onClick={() => {
                  if (window.confirm('Restore the default abnormal result settings?')) run('restore');
                }}>Restore defaults</button>
                <div>
                  <button type="button" className="secondary" disabled={busy} onClick={() => run('preview')}>Validate preview</button>
                  <button type="button" disabled={busy || !hasReason} onClick={() => run('save')}>Approve and save</button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
      {message && <p className={'settings-notice-box ' + message.type} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}
    </section>
  );
}