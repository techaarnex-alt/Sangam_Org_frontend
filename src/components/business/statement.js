// Inclusive period. For example, 1 January through 31 March is three months.
export function lastDay(from, today) {
  if (!from) return today;
  const start = new Date(from);
  const end = new Date(from);
  end.setUTCMonth(start.getUTCMonth() + 3, 1);
  const target = end.getUTCMonth();
  end.setUTCDate(start.getUTCDate() - 1);
  if (end.getUTCMonth() !== target && start.getUTCDate() > 1) end.setUTCDate(0);
  return end > new Date(today) ? today : end.toISOString().slice(0, 10);
}

function cell(value) {
  const text = String(value ?? '');
  // Keep user-entered names and references from becoming spreadsheet formulas.
  const safe = /^\s*[=+@-]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function statementCsv({ from, to, payments, split, total, stamp }) {
  const lines = [];
  const add = (...values) => lines.push(values.map(cell).join(','));
  add('Business statement', 'From (IST)', from, 'To (IST)', to);
  add('Transactions', payments.length);
  add('Total collected (INR)', total.toFixed(2));
  add();
  add('Payment method', 'Amount (INR)');
  for (const [method, paise] of split) add(method || 'Unknown', (paise / 100).toFixed(2));
  add();
  add('Date and time (IST)', 'Report no.', 'Patient name', 'Referred by', 'Method', 'Amount (INR)', 'Status', 'Transaction ID');
  for (const { paidAt, reportId, method, amount, _id } of payments) {
    add(stamp(new Date(paidAt)), reportId?.reportNumber, reportId?.patientSnapshot?.name,
      reportId?.doctorSnapshot?.name, method || 'Unknown', (Math.round(amount * 100) / 100).toFixed(2), 'Received', _id);
  }
  return '\uFEFF' + lines.join('\r\n');
}

export function downloadStatement(options) {
  const file = new Blob([statementCsv(options)], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'Payments_' + options.from + '_to_' + options.to + '.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
