const highlightColor = '#fff2c7';
function reportFormat(settings) {
  return {
    fontFamily: '"' + (settings?.fontFamily || 'Arial Black') + '", Arial, sans-serif',
    fontWeight: settings?.bold === false ? 400 : settings?.fontWeight || 900,
    fontSize: settings?.fontSize ? settings.fontSize + 'px' : undefined,
  };
}

export function abnormalTestNameStyle(flag, settings) {
  return settings?.highlightTestName && settings.enabled !== false && ['H', 'L'].includes(flag)
    ? { ...reportFormat(settings), color: settings.resultColor || '#000000' }
    : undefined;
}

export function abnormalPresentation(flag, settings, surface) {
  if (!['H', 'L'].includes(flag) || settings?.enabled === false) return null;
  if (settings?.[surface] === false) return null;
  const high = flag === 'H';
  const label = (high ? settings?.highLabel : settings?.lowLabel) || flag;
  const before = settings?.position === 'before';
  if (surface === 'showEntry') {
    return { label, before, flagStyle: { color: high ? settings?.highColor : settings?.lowColor } };
  }
  const format = reportFormat(settings);
  return {
    label, before,
    valueStyle: settings?.formatValue === false ? undefined : { ...format, color: settings?.resultColor || '#000000' },
    flagStyle: settings?.formatFlag === false ? undefined : { ...format, color: settings?.flagColor || '#000000' },
  };
}

export function publishClinicalConfigurationChange() {
  if (typeof BroadcastChannel !== 'function') return;
  const channel = new BroadcastChannel('sangam-clinical-configuration');
  channel.postMessage('approved');
  channel.close();
}
