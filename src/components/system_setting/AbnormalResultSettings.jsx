import React, { useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { LuActivity, LuArrowDown, LuArrowLeftRight, LuArrowUp, LuBold, LuCheck, LuCircleCheck, LuEye, LuFlag, LuPalette, LuPencil, LuRotateCcw, LuType } from 'react-icons/lu';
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

const fieldIcons = {
  highLabel: LuArrowUp,
  lowLabel: LuArrowDown,
  highColor: LuArrowUp,
  lowColor: LuArrowDown,
  position: LuArrowLeftRight,
  fontFamily: LuType,
  fontWeight: LuBold,
  fontSize: LuType,
  resultColor: LuPalette,
  flagColor: LuPalette,
};

function IconLabel({ icon: Icon, children }) {
  return <span className="abnormal-icon-label"><Icon aria-hidden="true" />{children}</span>;
}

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
  const previewRef = useRef(null);

  useEffect(() => {
    if (message?.target !== 'preview') return;
    const preview = previewRef.current;
    if (!preview) return;
    preview.focus({ preventScroll: true });
    preview.scrollIntoView({
      block: 'center',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [message]);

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
        setMessage({ type: 'success', target: 'preview', text: 'Preview settings validated.' });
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
        <IconLabel icon={fieldIcons[key]}>{label}</IconLabel>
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
        <h2><IconLabel icon={LuActivity}>Abnormal result settings</IconLabel></h2>
        {config && <span className="abnormal-settings-version"><IconLabel icon={LuCircleCheck}>Approved version {config.version}</IconLabel></span>}
      </header>
      {!config && !message && (
        <p className="abnormal-settings-loading" role="status" aria-label="Loading settings">
          <span className="abnormal-settings-spinner" aria-hidden="true" />
        </p>
      )}
      {config && (
        <>
          <div className="abnormal-settings-grid">
            <fieldset disabled={busy || !canApprove}>
              <legend><IconLabel icon={LuFlag}>Flag display</IconLabel></legend>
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
              <legend><IconLabel icon={LuType}>Report formatting</IconLabel></legend>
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

          <section className="abnormal-settings-preview" aria-labelledby="abnormal-preview-heading" tabIndex={-1} ref={previewRef}>
            <div className="abnormal-preview-header">
              <h3 id="abnormal-preview-heading"><IconLabel icon={LuEye}>Live preview</IconLabel></h3>
              <label className="abnormal-setting-field">

                <select aria-label="Preview surface" value={surface} onChange={(event) => setSurface(event.target.value)}>
                  {Object.entries(previewSurfaces).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
            </div>
            <dl key={surface} className="abnormal-preview-samples">
              <div><dt><span style={surface !== 'showEntry' ? abnormalTestNameStyle('L', config) : undefined}>Hemoglobin</span></dt><dd><PreviewValue value="10.5" flag="L" config={config} surface={surface} /></dd></div>
              <div><dt><span style={surface !== 'showEntry' ? abnormalTestNameStyle('H', config) : undefined}>WBC count</span></dt><dd><PreviewValue value="15,000" flag="H" config={config} surface={surface} /></dd></div>
              <div><dt>Normal result</dt><dd>13.8</dd></div>
            </dl>
            {message?.target === 'preview' && (
              <p className="settings-notice-box success" role="status">
                <IconLabel icon={LuCircleCheck}>{message.text}</IconLabel>
              </p>
            )}
            {(!config.enabled || !config[surface]) && (
              <p className="abnormal-preview-note">
                {!config.enabled ? 'Automatic flagging is off.' : `Flags are hidden in ${previewSurfaces[surface].toLowerCase()}.`}
              </p>
            )}
          </section>

          {canApprove && (
            <div className="abnormal-settings-footer">
              <label className="abnormal-setting-field">
                <IconLabel icon={LuPencil}>Change reason</IconLabel>
                <input value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)} />
              </label>
              <div className="abnormal-settings-actions">
                <button type="button" className="secondary" disabled={busy || !hasReason} onClick={() => {
                  if (window.confirm('Restore the default abnormal result settings?')) run('restore');
                }}><IconLabel icon={LuRotateCcw}>Restore defaults</IconLabel></button>
                <div>
                  <button type="button" className="secondary" disabled={busy} onClick={() => run('preview')}><IconLabel icon={LuEye}>Validate preview</IconLabel></button>
                  <button type="button" disabled={busy || !hasReason} onClick={() => run('save')}><IconLabel icon={LuCheck}>Approve and save</IconLabel></button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
      {message && message.target !== 'preview' && <p className={'settings-notice-box ' + message.type} role={message.type === 'error' ? 'alert' : 'status'}>{message.text}</p>}
    </section>
  );
}
