const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const esbuild = require('esbuild');

const frontend = path.resolve(__dirname, '..');
const output = process.env.SANGAM_QA_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'sangam-printer-qa-'));
const edge = process.env.SANGAM_QA_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const layout = {
  top: 44, side: 10, x: 0, y: 0.9, rows: 15, fontSize: 14, rowPadding: 1,
  nameWidth: 30, showInterpretation: true, showSignature: true, showLogo: false, showWatermark: true,
};
const fixture = { revision: 1, approved: { version: 10, enabled: true, settings: {
  modes: { with: layout, without: { ...layout, rows: 12 } },
} }, history: [] };

function mockApi(initial) {
  let record = structuredClone(initial);
  const writes = [];
  let failApproval = false;
  const read = () => structuredClone(record);
  const nextRevision = (request) => {
    if (request.revision !== record.revision) throw Error('Stale revision');
    if (request.reason.trim().length < 3) throw Error('Reason required');
    record.revision += 1;
  };
  return {
    writes,
    failNextApproval: () => { failApproval = true; },
    api: {
      getReportDesign: async () => read(),
      previewReportDesign: async ({ settings }) => {
        const limits = { top: [35, 75], side: [8, 22], x: [-8, 8], y: [-8, 8], rows: [3, 20],
          fontSize: [10, 16], rowPadding: [1, 4], nameWidth: [28, 50] };
        for (const mode of Object.values(settings.modes)) {
          for (const [key, [min, max]] of Object.entries(limits)) {
            if (!Number.isFinite(mode[key]) || mode[key] < min || mode[key] > max) throw Error('Invalid ' + key);
          }
        }
        return { ...settings, assets: { watermarkAssetUrl: 'report.jpeg' } };
      },
      saveReportDesign: async (request) => {
        nextRevision(request);
        writes.push({ action: 'save', ...request });
        record.draft = { settings: request.settings, enabled: request.enabled };
        return read();
      },
      approveReportDesign: async (request) => {
        if (failApproval) { failApproval = false; throw Error('Simulated approval failure'); }
        if (!record.draft) throw Error('Draft required');
        nextRevision(request);
        writes.push({ action: 'approve', ...request });
        record.history.push({ ...record.approved, reason: request.reason, at: new Date().toISOString() });
        record.approved = { ...record.draft, version: record.approved.version + 1 };
        delete record.draft;
        return read();
      },
      discardReportDesign: async (request) => {
        nextRevision(request);
        writes.push({ action: 'discard', ...request });
        delete record.draft;
        return read();
      },
    },
  };
}

async function browserSuite() {
  const results = [];
  const root = document.getElementById('root');
  const pause = () => new Promise((resolve) => setTimeout(resolve, 60));
  const assert = (condition, message) => { if (!condition) throw Error(message); };
  const test = async (id, feature, input, expected, run) => {
    try { results.push({ id, feature, input, expected, actual: await run(), status: 'PASS' }); }
    catch (error) { results.push({ id, feature, input, expected, actual: error.message, status: 'FAIL' }); }
  };
  const query = (selector) => document.querySelector(selector);
  const valueOf = (key) => query('#printer-layout-' + key);
  const css = (name) => query('.sangam-document')?.style.getPropertyValue(name);
  const button = (name, scope = document) => [...scope.querySelectorAll('button')].find((node) =>
    node.getAttribute('aria-label') === name || node.textContent.trim() === name);
  const click = (name, scope) => {
    const target = button(name, scope);
    assert(target && !target.disabled, 'Missing or disabled: ' + name);
    target.click();
  };
  const change = (node, value) => {
    const type = node.tagName === 'SELECT' ? HTMLSelectElement
      : node.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(type.prototype, 'value').set.call(node, String(value));
    node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  };
  const open = () => query('.printer-reason-dialog[open]');
  const controls = [
    ['top', 'Top margin', 35, 75, 44, 49, 1, '--report-top', 'mm'],
    ['side', 'Side margins', 8, 22, 10, 15, 1, '--report-side', 'mm'],
    ['x', 'Horizontal calibration', -8, 8, 0, 2, 0.1, '--report-offset-x', 'mm'],
    ['y', 'Vertical calibration', -8, 8, 0.9, 2.9, 0.1, '--report-offset-y', 'mm'],
    ['rows', 'Maximum rows per page', 3, 20, 15, 8, 1],
    ['fontSize', 'Table font size', 10, 16, 14, 12, 1],
    ['rowPadding', 'Vertical row padding', 1, 4, 1, 2, 0.1, '--report-row-padding', 'mm'],
    ['nameWidth', 'Test name column', 28, 50, 30, 40, 1, '--report-name-width', '%'],
  ];
  await pause();
  const widths = [[1920, 1580, 8], [1440, 1100, 8], [1366, 1026, 4], [1280, 940, 4], [768, 740, 4], [390, 366, 2], [320, 296, 2]];
  for (const [viewport, workspace, expected] of widths) {
    await test('UI-' + viewport, 'Responsive slider grid', 'Workspace ' + workspace + 'px', expected + ' columns; no horizontal overflow', async () => {
      root.style.width = workspace + 'px';
      await pause();
      const grid = query('.printer-slider-grid');
      const columns = getComputedStyle(grid).gridTemplateColumns.split(/\s+/).length;
      assert(columns === expected, 'Actual columns: ' + columns);
      assert(root.scrollWidth <= root.clientWidth + 1, 'Workspace overflow: ' + (root.scrollWidth - root.clientWidth) + 'px');
      assert([...grid.querySelectorAll('label')].map((l) => l.textContent.trim()).join('|') === controls.map((c) => c[1]).join('|'), 'Unexpected slider order');
      return columns + ' columns; ordered; no workspace overflow';
    });
  }
  root.style.width = '1500px';
  await pause();
  await test('UI-STICKY', 'Desktop dock / preview placement', 'Desktop workspace, scroll 350px', 'Dock stays visible without breaking document order', async () => {
    const dock = query('.printer-slider-dock');
    assert(dock.getBoundingClientRect().bottom <= query('.printer-preview').getBoundingClientRect().top, 'Preview ordering');
    window.scrollTo(0, 350); await pause();
    assert(Math.abs(dock.getBoundingClientRect().top) < 2, 'Dock top: ' + dock.getBoundingClientRect().top);
    window.scrollTo(0, 0); return 'Sticky at viewport top; preview rendered below dock';
  });
  for (const mode of ['with', 'without']) {
    change(query('.printer-mode-section select'), mode);
    await pause();
    for (const [key, label, min, max, base, target, step, variable, unit] of controls) {
      const approved = key === 'rows' && mode === 'without' ? 12 : base;
      await test('CTRL-' + mode + '-' + key, label, [min, max, target].join(', '), 'Bounds, stepper, slider/input sync, immediate preview and reset', async () => {
        const slider = () => query('input[type=range][aria-label="Adjust ' + label + '"]');
        assert(+slider().min === min && +slider().max === max && +slider().step === step, 'Range or precision mismatch');
        for (const [edge, action] of [[min, 'Decrease '], [max, 'Increase ']]) {
          change(slider(), edge); await pause();
          assert(+valueOf(key).value === edge && button(action + label)?.disabled, 'Boundary ' + edge + ' did not synchronize');
        }
        click('Decrease ' + label); await pause();
        assert(Math.abs(+valueOf(key).value - (max - step)) < 0.001, 'Decrease not applied');
        click('Increase ' + label); await pause();
        assert(+valueOf(key).value === max, 'Increase not applied');
        change(valueOf(key), target); await pause();
        assert(+slider().value === target, 'Numeric value did not synchronize to slider');
        if (variable) assert(css(variable) === target + unit, 'Preview CSS: ' + css(variable));
        if (key === 'fontSize') {
          const cell = query('.rk-supplied-table .rk-observed-value');
          assert(getComputedStyle(cell).fontSize === target + 'px', 'Actual result font ' + getComputedStyle(cell).fontSize);
        }
        if (key === 'rows') assert(query('.printer-preview-pages [role=status]').textContent !== 'Page 1 of 1', 'Multiple pages were not rendered');
        assert(query('.printer-changes').textContent.includes(label), 'Change comparison missing');
        click('Reset ' + label + ' to approved value'); await pause();
        assert(+valueOf(key).value === approved && +slider().value === approved, 'Reset did not restore ' + approved);
        return 'Bounds/steps and preview synchronized; reset to ' + approved;
      });
      if (+valueOf(key).value !== approved) {
        change(valueOf(key), approved); await pause();
      }
    }
  }
  change(query('.printer-mode-section select'), 'with');
  await pause();
  await test('MEASURE', 'Paper geometry and margins', '44→49, 10→15, x=2, y=2.9', 'A4 and top=51.9, left=17, right=13 mm', async () => {
    for (const [key, value] of Object.entries({ top: 49, side: 15, x: 2, y: 2.9 })) {
      change(valueOf(key), value); await pause();
    }
    const paper = query('.rk-report-paper');
    const bounds = paper.getBoundingClientRect();
    assert(Math.abs(bounds.width / bounds.height - 210 / 297) < 0.003, 'A4 ratio: ' + bounds.width / bounds.height);
    const style = getComputedStyle(paper);
    const measures = ['paddingTop', 'paddingLeft', 'paddingRight'].map((key) => parseFloat(style[key]) * 25.4 / 96);
    assert(measures.every((n, index) => Math.abs(n - [51.9, 17, 13][index]) < 0.03), 'Actual mm: ' + measures.join(', '));
    assert(query('.printer-measure-top').textContent.includes('51.9'), 'Guide label does not match');
    return measures.map((n) => n.toFixed(2)).join(', ') + ' mm; A4 ratio preserved';
  });
  await test('PREVIEW-ZOOM', 'Fit/zoom and guide visibility', 'Zoom +/−, Fit, toggles', 'Visual scale changes only; Fit has no inner overflow', async () => {
    click('Fit page'); await pause();
    const area = query('.printer-viewport');
    assert(area.scrollWidth <= area.clientWidth + 1 && area.scrollHeight <= area.clientHeight + 1,
      'Fit overflow: ' + (area.scrollWidth - area.clientWidth) + ', ' + (area.scrollHeight - area.clientHeight));
    const width = query('.rk-report-paper').getBoundingClientRect().width;
    click('Zoom in'); await pause();
    assert(query('.rk-report-paper').getBoundingClientRect().width > width && valueOf('top').value === '49', 'Zoom did not preserve settings');
    click('Zoom out'); await pause();
    const toggle = (label) => [...document.querySelectorAll('.printer-preview-tools label')].find((node) => node.textContent.trim() === label).querySelector('input');
    toggle('Rulers').click(); await pause(); assert(!query('.printer-ruler'), 'Ruler still present');
    toggle('Rulers').click();
    toggle('Guides').click(); await pause(); assert(!query('.printer-guides'), 'Guide still present');
    toggle('Guides').click(); await pause();
    toggle('Approved overlay').click(); await pause(); assert(query('.printer-guides.is-approved'), 'Overlay missing');
    toggle('View approved').click(); await pause(); assert(css('--report-top') === '44mm', 'Approved comparison incorrect');
    toggle('View approved').click(); await pause(); assert(css('--report-top') === '49mm', 'Unsaved view not restored');
    return 'Fit, zoom, ruler/guide toggles and approved comparison verified';
  });
  await test('PREVIEW-PAGES', 'Multi-page navigation', 'Long sample, Next/Previous', 'Change page and return without writes', async () => {
    change(query('.printer-preview-head select'), 'long'); await pause();
    assert(document.querySelectorAll('.rk-report-paper').length > 1, 'Long report remained single page');
    click('Next'); await pause();
    assert(query('.printer-preview-pages [role=status]').textContent.includes('Page 2'), 'Next did not advance');
    click('Previous'); await pause();
    assert(query('.printer-preview-pages [role=status]').textContent.includes('Page 1'), 'Previous did not rewind');
    return query('.printer-preview-pages [role=status]').textContent;
  });
  await test('PREVIEW-ELEMENTS', 'Report element switches', 'Toggle interpretation, signatures, logo, watermark and configuration', 'Only the intended element changes in preview', async () => {
    const toggle = (name) => [...document.querySelectorAll('.printer-side-left label')]
      .find((node) => node.textContent.trim() === name).querySelector('input');
    for (const [label, element] of [
      ['Show interpretation', '.sangam-interpretation'],
      ['Show signature', '.sangam-incharge-signature'],
      ['Show separate logo', '.rk-custom-logo'],
      ['Show separate watermark', '.rk-custom-watermark'],
    ]) {
      const input = toggle(label);
      for (let index = 0; index < 2; index += 1) {
        input.click(); await pause();
        assert(Boolean(query(element)) === input.checked, label + ' did not update ' + element);
      }
    }
    const enabled = toggle('Enable configuration');
    enabled.click(); await pause();
    assert(!css('--report-top') && valueOf('top').value === '49', 'Disabled layout did not use renderer defaults');
    enabled.click(); await pause();
    assert(css('--report-top') === '49mm', 'Re-enable did not restore current settings');
    return 'Visibility and local configuration toggle verified';
  });
  await test('CAL-DIRECTIONS', 'Guided calibration', '2 mm left/right/high/low; outlier 100 mm', 'Correct axis/sign and bounded suggestion', async () => {
    const assistant = query('.printer-calibration');
    assistant.open = true;
    for (const [direction, key, input, expected] of [['right','x',2,0],['left','x',2,2],['high','y',2,4.9],['low','y',2,2.9],['left','x',100,8]]) {
      change(assistant.querySelector('select'), direction);
      change(assistant.querySelector('input'), input);
      await pause();
      click('Apply to preview', assistant); await pause();
      assert(+valueOf(key).value === expected, direction + ': ' + valueOf(key).value);
    }
    return 'All four directions correct; 100 mm correction limited to +8 mm';
  });
  await test('CAL-SHEET', 'Calibration sheet invocation', 'Open print sheet using synthetic window', 'A4, 100 mm dimensions and actual-size print instructions', async () => {
    const original = window.open;
    let html = '';
    let printed = false;
    window.open = () => ({ document: { open() {}, close() {}, write(value) { html = value; } }, focus() {}, print() { printed = true; } });
    try {
      click('Print calibration sheet');
      assert(printed && html.includes('size:A4') && html.includes('width:100mm;height:100mm') && html.includes('actual size'), 'Calibration sheet contract missing');
      return 'Print invoked with A4 100 mm square';
    } finally { window.open = original; }
  });
  await test('FLOW-INVALID', 'Invalid configuration', 'Top margin 76 and then blank', 'Validation rejects both; write count zero', async () => {
    for (const invalid of [76, '']) {
      change(valueOf('top'), invalid); await pause();
      click('Validate and preview'); await pause();
      assert(query('.report-design-error')?.textContent.includes('Invalid top'), 'Invalid value accepted: ' + invalid);
    }
    change(valueOf('top'), 49); await pause();
    assert(window.qa.writes.length === 0, 'Validation or slider caused write');
    return 'Out-of-range and empty values rejected';
  });
  await test('FLOW-DRAFT', 'Save draft, reason and remount', 'Blank reason, then “QA review”', 'Explicit draft only; reload restores draft', async () => {
    click('Save draft'); await pause();
    assert(open()?.querySelector('[type=submit]').disabled, 'Blank reason not blocked');
    change(open().querySelector('textarea'), 'QA review'); await pause();
    click('Save draft', open()); await pause();
    assert(!open() && window.qa.writes.at(-1)?.action === 'save', 'Draft not saved');
    window.qaMount(); await pause();
    assert(valueOf('top').value === '49' && document.body.textContent.includes('Draft saved'), 'Saved draft not restored after remount');
    return 'Draft persisted in mock; restored on remount';
  });
  await test('FLOW-APPROVAL', 'Approval failure, retry and history', 'Edit draft; simulate failed approve then retry', 'Save once, no duplicate approval, preserve reason on failure', async () => {
    click('Increase Top margin'); await pause();
    window.qa.failNextApproval();
    click('Save & approve'); await pause();
    change(open().querySelector('textarea'), 'QA approval'); await pause();
    click('Save & approve', open()); await pause();
    assert(open()?.textContent.includes('Simulated approval failure'), 'Missing error in dialog');
    assert(open()?.querySelector('textarea').value === 'QA approval', 'Reason lost on failure');
    const before = window.qa.writes.length;
    click('Approve draft', open()); await pause();
    assert(window.qa.writes.length === before + 1 && window.qa.writes.at(-1).action === 'approve', 'Retry saved another draft or did not approve');
    assert(!open() && document.body.textContent.includes('Approved version 11'), 'Approved version not reflected');
    assert(query('.report-design-history').textContent.includes('Version 10'), 'Version history missing');
    return 'Failure shown; retry approved the saved draft once with history';
  });
  await test('FLOW-RESET', 'Reset and cancel', 'Edit then reset; open and cancel approval', 'No persistence until submit', async () => {
    const writes = window.qa.writes.length;
    click('Increase Top margin'); await pause();
    click('Save & approve'); await pause();
    click('Cancel', open()); await pause();
    click('Reset all to approved'); await pause();
    assert(valueOf('top').value === '50' && window.qa.writes.length === writes, 'Reset/Cancel persisted or did not restore approved value');
    return 'Restored 50 mm; no new writes';
  });
  const output = document.createElement('script');
  output.id = 'qa-results';
  output.type = 'application/json';
  output.textContent = JSON.stringify(results);
  document.body.append(output);
}

async function main() {
  fs.mkdirSync(output, { recursive: true });
  const panels = ['CBC', 'LFT', 'KFT', 'Lipid Profile', 'Widal', 'Dengue', 'Urine Routine', 'Individual investigation'];
  const tests = panels.flatMap((name, index) => [0, 1].map((row) => ({
    name: name + ' synthetic result ' + (row + 1), reportItemId: index + '-' + row,
    category: 'Synthetic department', bookableTestId: 'test-' + index, bookedServiceId: 'service-' + index,
    value: '12.5', unit: 'units', range: '10–15', testType: 'investigation',
  })));
  const printFixture = {
    status: 'Final', number: 'QA-SYNTHETIC', tests,
    bookedServices: panels.map((name, index) => ({ name, bookableTestId: 'test-' + index, serviceId: 'service-' + index })),
    finalResultIds: tests.filter(({ reportItemId }) => reportItemId !== '7-1').map(({ reportItemId }) => reportItemId),
    interpretations: [{
      id: 'qa-rich', bookedServiceId: 'service-0', testNameSnapshot: 'CBC', title: 'Synthetic interpretation',
      visible: true, contentFormat: 'html', order: 0, contentHtml: '<p>Layout only. Synthetic QA content.</p><table><thead><tr><th>Parameter</th><th>Observation</th></tr></thead><tbody>' +
        Array.from({ length: 35 }, (_, index) => '<tr><td>Synthetic row ' + (index + 1) + '</td><td>Layout fixture</td></tr>').join('') + '</tbody></table>',
    }],
    reportDesignSnapshot: { ...fixture.approved.settings, assets: { watermarkAssetUrl: 'report.jpeg' } },
  };
  await esbuild.build({
    stdin: { resolveDir: frontend, loader: 'jsx', contents:
      "import React from 'react'; import {createRoot} from 'react-dom/client'; import './src/styles.css'; import './src/theme.css'; import './src/components/settings/Settings.css'; import Studio from './src/components/system_setting/ReportDesigner.jsx'; import ReportDocument from './src/components/reports/ReportDocument.jsx'; const root=createRoot(document.getElementById('root')); let key=0; window.qaMount=()=>root.render(<Studio standalone key={++key}/>); if(location.search.includes('print')) {root.render(<ReportDocument report={" + JSON.stringify(printFixture) + "} patient={{name:'Synthetic Patient',age:30,gender:'Female', id:'QA-ONLY'}} withoutLetterhead={location.search.includes('without')} />);} else {window.qaMount(); if(!location.search.includes('screenshot')) (" + browserSuite.toString() + ")();}",
    },
    outfile: path.join(output, 'studio.js'), bundle: true, loader: { '.ttf': 'dataurl' }, external: ['/report-watermark.png'],
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env.BASE_URL': '"./"' },
    plugins: [{ name: 'synthetic-api', setup(build) {
      build.onResolve({ filter: /^\.\.\/\.\.\/api$/ }, () => ({ path: 'studio-api', namespace: 'fixture' }));
      build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
        contents: 'window.qa=(' + mockApi.toString() + ')(' + JSON.stringify(fixture) + '); export const api=window.qa.api;',
      }));
    } }],
  });
  const html = path.join(output, 'index.html');
  fs.writeFileSync(html, '<meta charset="utf-8"><link rel="stylesheet" href="studio.css"><main id="root"></main><script src="studio.js"></script>');
  for (const asset of ['report.jpeg', 'sangam-logo.jpg', 'doctor-signature-transparent.png']) {
    const localAsset = path.join(frontend, 'public', asset);
    if (fs.existsSync(localAsset)) fs.copyFileSync(localAsset, path.join(output, asset));
  }
  const args = ['--headless=new', '--disable-gpu', '--disable-background-networking', '--no-first-run',
    '--window-size=1720,1050', '--user-data-dir=' + path.join(output, 'profile')];
  const execute = (flags) => spawnSync(edge, [...args, ...flags], { encoding: 'utf8', timeout: 45000, maxBuffer: 12 * 1024 * 1024, windowsHide: true });
  const r = execute(['--virtual-time-budget=22000', '--dump-dom', pathToFileURL(html).href]);
  const json = r.stdout?.match(/<script id="qa-results" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  if (!json) throw Error(r.error?.message || r.stderr?.slice(-900) || 'Browser test output missing');
  const results = JSON.parse(json);
  for (const mode of ['with', 'without']) {
    const pageUrl = pathToFileURL(html).href + '?print=' + mode;
    const result = execute(['--virtual-time-budget=2500', '--dump-dom', pageUrl]);
    const dom = result.stdout || '';
    const filename = path.join(output, 'synthetic-' + mode + '-letterhead.pdf');
    execute(['--virtual-time-budget=2500', '--no-pdf-header-footer', '--print-to-pdf=' + filename, pageUrl]);
    const pdf = fs.existsSync(filename) ? fs.readFileSync(filename, 'latin1') : '';
    const boxes = [...pdf.matchAll(/\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/g)];
    const a4 = boxes.length && boxes.every(([, w, h]) => Math.abs(+w - 595.28) < 2 && Math.abs(+h - 841.89) < 2);
    const hasLetterhead = dom.includes('class="rk-print-stationery"');
    const visibleText = dom.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').toLowerCase();
    const missing = panels.filter((name) => !visibleText.includes(name.toLowerCase() + ' synthetic result 1'));
    const excludedPresent = visibleText.includes('individual investigation synthetic result 2');
    const lastRowPresent = visibleText.includes('synthetic row 35');
    const studioPresent = dom.includes('class="printer-guides');
    const content = missing.length === 0 && !excludedPresent && lastRowPresent && !studioPresent;
    const pages = [...pdf.matchAll(/\/Type\s*\/Page\b/g)].length;
    results.push({
      id: 'PDF-' + mode, feature: 'A4 browser print and report content',
      input: 'Synthetic mixed panels with long table and one excluded result',
      expected: 'A4 multipage PDF, correct letterhead, selected results only, complete table, no Studio guides',
      actual: `${pages} PDF pages; media box ${boxes[0]?.slice(1).join('×') ?? 'missing'} pt; letterhead=${hasLetterhead}; missing panels=${missing.join(', ') || 'none'}; excluded result present=${excludedPresent}; final table row present=${lastRowPresent}; Studio guides present=${studioPresent}`,
      status: a4 && pages > 1 && hasLetterhead === (mode === 'with') && content ? 'PASS' : 'FAIL',
    });
  }
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
  for (const test of results) console.log(test.status, test.id, test.actual);
  const screenshot = execute(['--virtual-time-budget=1500', '--screenshot=' + path.join(output, 'desktop.png'), pathToFileURL(html).href + '?screenshot']);
  console.log('Artifacts:', output, '| screenshot exit:', screenshot.status);
  if (results.some(({ status }) => status === 'FAIL')) process.exitCode = 1;
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
