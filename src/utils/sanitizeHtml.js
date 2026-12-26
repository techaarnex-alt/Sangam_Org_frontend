import DOMPurify from 'dompurify';

const ALLOWED_TAGS = [
  'p',
  'br',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'blockquote',
  'ul',
  'ol',
  'li',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'sub',
  'sup',
  'mark',
  'span',
  'a',
  'code',
  'pre',
  'table',
  'colgroup',
  'col',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
];

const ALLOWED_ATTRS = [
  'style',
  'href',
  'target',
  'rel',
  'colspan',
  'rowspan',
  'colwidth',
  'span',
  'data-color',
  'data-border-style',
  'data-align',
  'data-valign',
  'data-indent',
];

const SAFE_COLOR_RE = /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\)|transparent|inherit|black|white|red|blue|green|navy|teal|gray|grey|maroon|orange|purple|yellow)$/i;
const SAFE_SIZE_RE = /^(?:[89]|[12]\d|3[0-6])px$|^(?:[789]|1\d|2[0-8])pt$|^(?:0\.\d+|1(?:\.\d+)?|2(?:\.[0-5])?)r?em$/i;
const SAFE_DIM_RE = /^\d{1,4}(?:\.\d{1,2})?(?:px|%|mm|cm|em|rem)?$/i;
const SAFE_LINE_HEIGHT_RE = /^(?:normal|(?:1(?:\.\d{1,2})?|2(?:\.\d{1,2})?|3(?:\.0+)?)|(?:[89]\d|1\d\d|2\d\d|300)%|(?:1[0-9]|2\d|3\d|4[0-8])px)$/i;
const SAFE_FONT_FAMILY_RE = /^[a-z0-9\s,'"-]{1,120}$/i;
const SAFE_BORDER_VAL_RE = /^(?:none|0|solid|dashed|dotted|\d{1,2}(?:\.\d+)?px(?:\s+(?:solid|dashed|dotted|none))?(?:\s+(?:#(?:[0-9a-f]{3}|[0-9a-f]{6})|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|[a-z]+))?)$/i;

const STYLE_RULES = {
  color: (v) => SAFE_COLOR_RE.test(v),
  'background-color': (v) => SAFE_COLOR_RE.test(v),
  'font-family': (v) => SAFE_FONT_FAMILY_RE.test(v) && !/url\(|expression\(/i.test(v),
  'font-size': (v) => SAFE_SIZE_RE.test(v),
  'text-align': (v) => /^(?:left|center|right|justify)$/i.test(v),
  'vertical-align': (v) => /^(?:top|middle|bottom)$/i.test(v),
  'line-height': (v) => SAFE_LINE_HEIGHT_RE.test(v),
  'margin-left': (v) => /^(?:0|(?:[1-9]\d?|1\d\d|2[0-4]\d)(?:px)?)$/i.test(v),
  width: (v) => SAFE_DIM_RE.test(v),
  'min-width': (v) => SAFE_DIM_RE.test(v),
  'border-collapse': (v) => /^collapse$/i.test(v),
  'border-style': (v) => /^(?:none|solid|dashed|dotted)$/i.test(v),
  'border-color': (v) => SAFE_COLOR_RE.test(v),
  border: (v) => SAFE_BORDER_VAL_RE.test(v),
  padding: (v) => /^\d{1,2}(?:\.\d+)?px(?:\s+\d{1,2}(?:\.\d+)?px)*$/i.test(v),
};

function filterInlineStyle(styleValue) {
  if (!styleValue) return '';
  const kept = [];
  for (const part of String(styleValue).split(';')) {
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    const val = part.slice(colon + 1).trim();
    const check = STYLE_RULES[prop];
    if (check && check(val)) {
      kept.push(`${prop}: ${val}`);
    }
  }
  return kept.join('; ');
}

function postProcessDoc(container) {
  container.querySelectorAll('a').forEach((link) => {
    const href = String(link.getAttribute('href') || '').trim();
    if (!/^(?:https?:|mailto:|tel:)/i.test(href)) {
      const span = document.createElement('span');
      span.innerHTML = link.innerHTML;
      link.replaceWith(span);
    } else {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer nofollow');
    }
  });
  container.querySelectorAll('*').forEach((el) => {
    if (el.hasAttribute('style')) {
      const cleanStyle = filterInlineStyle(el.getAttribute('style'));
      if (cleanStyle) el.setAttribute('style', cleanStyle);
      else el.removeAttribute('style');
    }
    if (el.tagName === 'TABLE' && el.hasAttribute('data-border-style')) {
      const borderPreset = String(el.getAttribute('data-border-style')).toLowerCase();
      if (!['all', 'horizontal', 'minimal', 'none'].includes(borderPreset)) {
        el.setAttribute('data-border-style', 'all');
      }
    }
    if (el.tagName === 'MARK' && el.hasAttribute('data-color')) {
      if (!SAFE_COLOR_RE.test(String(el.getAttribute('data-color')).trim())) {
        el.removeAttribute('data-color');
      }
    }
  });
}

export function sanitizeInterpretationHtml(html) {
  if (html == null) return '';
  const raw = String(html);
  if (!raw.trim()) return '';
  const clean = DOMPurify.sanitize(raw, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ALLOWED_ATTRS,
    ADD_URI_SAFE_ATTR: ALLOWED_ATTRS,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'img', 'form', 'input', 'textarea', 'select'],
  });
  if (typeof document === 'undefined') return clean.trim();
  const host = document.createElement('div');
  host.innerHTML = clean;
  postProcessDoc(host);
  return host.innerHTML.trim();
}

export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function plainTextToHtml(text) {
  const clean = String(text ?? '').trim();
  if (!clean) return '';
  return clean
    .split(/\r?\n\r?\n+/)
    .map((block) => `<p>${escapeHtml(block).replace(/\r?\n/g, '<br />')}</p>`)
    .join('');
}

export function extractPlainTextFromHtml(html) {
  if (!html) return '';
  const safe = sanitizeInterpretationHtml(html);
  if (typeof document !== 'undefined') {
    const host = document.createElement('div');
    host.innerHTML = safe;
    return (host.textContent || host.innerText || '').replace(/\s+/g, ' ').trim();
  }
  return safe
    .replace(/<\/(?:p|h[1-4]|li|tr|blockquote)>\s*/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hasMeaningfulInterpretationContent(html) {
  if (!html) return false;
  const safe = sanitizeInterpretationHtml(html);
  if (typeof document !== 'undefined') {
    const host = document.createElement('div');
    host.innerHTML = safe;
    if (host.querySelector('table, hr, ul, ol')) {
      const cells = host.querySelectorAll('td, th');
      if (cells.length > 0) return true;
      if (host.querySelector('hr')) return true;
    }
    return (host.textContent || '').trim().length > 0;
  }
  return extractPlainTextFromHtml(safe).length > 0 || /<hr\b|<table\b/i.test(safe);
}

// Synchronous UTF-8 SHA-256 matching Node crypto.createHash('sha256') for client dirty/review state checks.
function sha256HexSync(str) {
  const bytes = new TextEncoder().encode(str);
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let i = 0; i < paddedLen; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, '0')).join('');
}

export function computeInterpretationContentHash({ title = '', contentHtml = '' }) {
  const normalizedTitle = String(title ?? '').trim().replace(/\s+/g, ' ');
  const normalizedHtml = sanitizeInterpretationHtml(contentHtml).replace(/>\s+</g, '><').trim();
  return sha256HexSync(`${normalizedTitle}\n::\n${normalizedHtml}`);
}
