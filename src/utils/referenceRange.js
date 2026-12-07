const NUMBER = '[-+]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?|[-+]?\\.\\d+';
const numeric = new RegExp('^(?:' + NUMBER + ')$');
// Units are displayed with the reference range but must not prevent numeric
// high/low evaluation (for example, `0.20-1.20 mg/dL` or `<0.3 mg/dL`).
const OPTIONAL_UNIT = '(?:\\s*(?:%|[a-zµμ][a-z0-9µμ/^²³.-]*))?';
const interval = new RegExp(
  '^(' + NUMBER + ')\\s*(?:[-–—]|to)\\s*(' + NUMBER + ')' + OPTIONAL_UNIT + '$',
  'i'
);
const threshold = new RegExp(
  '^(<=|>=|<|>|≤|≥|below|above)\\s*(' + NUMBER + ')' + OPTIONAL_UNIT + '$',
  'i'
);
const numberFrom = (value) => {
  const text = String(value ?? '').trim().replace(/\u2212/g, '-');
  return numeric.test(text) ? Number(text.replace(/,/g, '')) : null;
};

const qualitativeOptions = (range, inputType) => {
  const text = String(range ?? '').trim().toLowerCase();
  if (/^(?:non[- ]reactive|reactive)(?:\s*\/\s*(?:non[- ]reactive|reactive))?$/.test(text)) {
    return ['Non-reactive', 'Reactive'];
  }
  if (/^(?:negative|positive)(?:\s*\/\s*(?:negative|positive))?$/.test(text) ||
      /^positive\s+[\u2013\u2014-].*\/\s*negative$/.test(text) || (!text && inputType === 'qualitative')) {
    return ['Negative', 'Positive'];
  }
  return [];
};

const getResultFlag = (value, range, alertable = true, gender) => {
  if (alertable === false) return '';
  let reference = String(range ?? '').trim().replace(/\u2212/g, '-');
  const qualitative = qualitativeOptions(reference);
  if (qualitative.length) {
    const normalize = (text) => String(text ?? '').trim().toLowerCase().replace(/non[ -]reactive/g, 'non-reactive');
    const expected = normalize(reference);
    const observed = normalize(value);
    return qualitative.some((option) => normalize(option) === expected) &&
      qualitative.some((option) => normalize(option) === observed) && observed !== expected ? 'A' : '';
  }

  const observed = numberFrom(value);
  if (!Number.isFinite(observed)) return '';
  if (/^(?:male|female|m|f)\b/i.test(reference)) {
    const sex = String(gender ?? '').trim().toLowerCase();
    if (sex !== 'male' && sex !== 'female') return '';
    const sections = reference
      .split(/[;\u00b7]/)
      .map((section) => section.trim().match(/^(male|female|m|f)\s*:?\s*(.+)$/i))
      .filter(Boolean);
    reference = sections.find((section) => section[1].toLowerCase()[0] === sex[0])?.[2]?.trim() || '';
  }
  // A single trailing parenthetical note is supported. Multiple rules stay
  // unclassified rather than producing a potentially misleading flag.
  reference = reference.replace(/\s*\([^()]*\)\s*$/, '').trim();
  const bounds = reference.match(interval);
  if (bounds) {
    const low = numberFrom(bounds[1]);
    const high = numberFrom(bounds[2]);
    return low > high ? '' : observed < low ? 'L' : observed > high ? 'H' : '';
  }
  const limit = reference.match(threshold);
  if (!limit) return '';
  const operator = limit[1].toLowerCase();
  const boundary = numberFrom(limit[2]);
  if (operator === '<' || operator === 'below') return observed >= boundary ? 'H' : '';
  if (operator === '<=' || operator === '\u2264') return observed > boundary ? 'H' : '';
  if (operator === '>' || operator === 'above') return observed <= boundary ? 'L' : '';
  return observed < boundary ? 'L' : '';
};

export { getResultFlag, qualitativeOptions };
