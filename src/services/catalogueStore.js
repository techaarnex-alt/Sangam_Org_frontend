// Browser-local test catalogue for New Sangam Diagnostic Centre.
// It mirrors the nested catalogue structure of the original React app
// (categories -> tests -> parameters) without needing a server.
import {
  CATALOGUE_STORAGE_KEY,
  CATALOGUE_VERSION,
} from '../constants';
import { SANGAM_PANELS, SANGAM_TESTS } from '../data/sangamCatalogue';
import { PDF_PROFILE_DEFINITIONS } from '../data/pdfProfileDefinitions';

const ORDER_KEY = 'sangam-category-order-v1';
const normaliseName = (value) =>
  String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

const makeId = () =>
  `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const RANGE_TO_VALIDATE = 'Not supplied in the price-list PDF - laboratory validation required.';

// These are result fields, not separately billable investigations. The
// catalogue price list identifies the four CBC/haemogram services but does
// not enumerate their result columns. They are expanded here so the result
// entry screen matches the service that was booked. RDW-CV is included
// because it is a standard automated CBC red-cell index; its interval must
// remain analyser/laboratory validated.
const CBC_RESULT_COMPONENTS = [
  'Haemoglobin',
  'Total Leukocyte Count',
  'Platelet Count',
  'RBC Count',
  'PCV / Haematocrit',
  'MCV',
  'MCH',
  'MCHC',
  {
    name: 'RDW-CV',
    unit: '%',
    referenceRange: 'Laboratory-validated reference range required.',
    inputType: 'numeric',
  },
  'Neutrophils',
  'Lymphocytes',
  'Eosinophils',
  'Monocytes',
  'Basophils',
];

// Reference values transcribed from the supplied CBC example. They must be
// validated for the patient's age, sex and the laboratory's analyser before
// use; automatic high/low flags are disabled for these example intervals.
const SAMPLE_CBC_COMPONENTS = [
  ['Haemoglobin', 'g/dL', '13 - 17'],
  ['Total Leukocyte Count', 'cells/cumm', '4800 - 10800'],
  ['Neutrophils', '%', '40 - 80'],
  ['Lymphocytes', '%', '20 - 40'],
  ['Eosinophils', '%', '1 - 6'],
  ['Monocytes', '%', '2 - 10'],
  ['Basophils', '%', '< 2'],
  ['Platelet Count', 'lakhs/cumm', '1.5 - 4.1'],
  ['RBC Count', 'million/cumm', '4.5 - 5.5'],
  ['PCV / Haematocrit', '%', '40 - 50'],
  ['MCV', 'fL', '83 - 101'],
  ['MCH', 'pg', '27 - 32'],
  ['MCHC', '%', '31.5 - 34.5'],
  ['MPV', 'fL', '6.5 - 12'],
  ['RDW-SD', 'fL', '39 - 46'],
  ['RDW-CV', '%', '11.6 - 14'],
  ['P-LCR', '%', '19.7 - 42.4'],
  ['PDW', 'fL', '9.6 - 15.2'],
].map(([name, unit, referenceRange]) => ({
  name, unit, referenceRange: `${referenceRange} (verify)`, alertable: false,
}));

// The supplied CBC with P/S list repeats PCV, MCV and MCH under synonyms.
// Keep one field per measurement and leave new intervals for lab validation.
const CBC_WITH_SMEAR_COMPONENTS = [
  ...['Absolute Basophil Count', 'Absolute Eosinophil Count',
    'Absolute Lymphocyte Count', 'Absolute Monocyte Count',
    'Absolute Neutrophil Count'].map((name) => ({
    name, unit: '', referenceRange: 'Laboratory validation required', alertable: false,
  })),
  ...['Basophils', 'Eosinophils', 'Haemoglobin', 'Lymphocytes', 'MCH', 'MCHC', 'MCV']
    .map((name) => SAMPLE_CBC_COMPONENTS.find((field) => field.name === name)),
  { name: 'Mentzer Index (MCV/RBC)', referenceRange: 'Laboratory validation required', alertable: false },
  ...['Monocytes', 'Neutrophils', 'RBC Count', 'Total Leukocyte Count', 'Platelet Count',
    'PCV / Haematocrit', 'RDW-CV', 'RDW-SD', 'MPV']
    .map((name) => SAMPLE_CBC_COMPONENTS.find((field) => field.name === name)),
  { name: 'Neutrophil-Lymphocyte Ratio (NLR)', referenceRange: 'Laboratory validation required', alertable: false },
  ...['Platelet Morphology', 'RBC Morphology', 'WBC Morphology'].map((name) => ({
    name, unit: '', referenceRange: 'As reported', inputType: 'text', alertable: false,
  })),
];

// Starter result-entry fields based on published laboratory test descriptions.
// Individual laboratories must validate the offered components and intervals.
const numericField = (name, unit = '') => ({ name, unit, referenceRange: 'Laboratory validation required', alertable: false });
const textField = (name) => ({ name, unit: '', referenceRange: 'Laboratory validation required', inputType: 'text', alertable: false });
const URINALYSIS_FIELDS = [
  textField('Colour'), textField('Appearance'), numericField('Specific Gravity'), numericField('pH'),
  ...['Protein', 'Glucose', 'Ketones', 'Bilirubin', 'Blood', 'Urobilinogen', 'Nitrite', 'Leukocyte Esterase'].map(textField),
  numericField('RBC', '/HPF'), numericField('WBC / Pus Cells', '/HPF'),
  textField('Epithelial Cells'), textField('Casts'), textField('Crystals'), textField('Bacteria'),
];
const SEMEN_FIELDS = [
  textField('Appearance'), numericField('Volume', 'mL'), numericField('pH'), textField('Viscosity'),
  numericField('Sperm Concentration', 'million/mL'), numericField('Total Sperm Count', 'million/ejaculate'),
  numericField('Motility', '%'), textField('Motility Grade'), textField('Agglutination'),
  numericField('Viability', '%'), numericField('Normal Morphology', '%'), numericField('WBC', 'million/mL'),
];

const TEST_PARAMETER_DEFINITIONS = {
  'DIFFERENTIAL LEUCOCYTE COUNT (DLC)': ['Neutrophils', 'Lymphocytes', 'Monocytes', 'Eosinophils', 'Basophils'].map((name) => numericField(name, '%')),
  'ELECTROLYTE PROFILE (Sodium,Potassium,Chloride)': ['Sodium', 'Potassium', 'Chloride'].map((name) => numericField(name)),
  'URINARY ELECTROLYTES PROFILE (Na,K & Cl)': ['Urine Sodium', 'Urine Potassium', 'Urine Chloride'].map((name) => numericField(name)),
  'URINE EXAMINATION ROUTINE (CUE)': URINALYSIS_FIELDS,
  'SEMEN ANALYSIS - SEMINOGRAM': SEMEN_FIELDS,
  'Semen Analysis': SEMEN_FIELDS,
  'COMPLETE BLOOD COUNT (CBC)': SAMPLE_CBC_COMPONENTS,
  'COMPLETE BLOOD COUNT (CBC) WITH P/S': CBC_WITH_SMEAR_COMPONENTS,
  'COMPLETE HAEMOGRAM (CBC WITH PS +ESR)': [
    ...CBC_RESULT_COMPONENTS,
    { name: 'Peripheral Smear', inputType: 'text' },
    'ESR',
  ],
  'COMPLETE HAEMOGRAM WITHOUT PS (CBC+ESR)': [
    ...SAMPLE_CBC_COMPONENTS,
    { name: 'ESR (Wintrobe)', unit: 'mm for 1st hour', referenceRange: '0 - 9 (verify)', alertable: false },
  ],
};

// The price list writes many profile components using abbreviations or a
// different word order from the individual investigation catalogue.  Only
// explicit aliases are resolved; an uncertain name is deliberately left for
// laboratory validation instead of being given a guessed clinical range.
const COMPONENT_ALIASES = {
  'BLOOD GLUCOSE RANDOM': 'Blood Sugar Random',
  'GLUCOSE RANDOM': 'Blood Sugar Random',
  'GLUCOSE FASTING': 'Blood Sugar Fasting',
  'BLOOD GLUCOSE PP': 'Blood Sugar Post Prandial',
  'GLUCOSE PP': 'Blood Sugar Post Prandial',
  'CREATNINE': 'Serum Creatinine',
  'CREATININE SERUM': 'Serum Creatinine',
  'UREA': 'Blood Urea',
  'BUN BLOOD UREA NITROGEN': 'Blood Urea Nitrogen',
  'URIC ACID SERUM': 'Uric Acid',
  'SODIUM NA': 'Sodium',
  'POTASSIUM K': 'Potassium',
  'THYROID STIMULATING HORMONE TSH': 'TSH',
  'T3': 'Total T3',
  'T4': 'Total T4',
  'HBA1C': 'HbA1c',
  'VITAMIN D3 25 HYDROXY': 'Vitamin D',
  'FOLIC ACID': 'Folate',
  'IRON': 'Serum Iron',
  'IRON SERUM': 'Serum Iron',
  'TIBC TOTAL IRON BINDING CAPACITY': 'TIBC',
  'ERYTHROCYTE SEDIMENTATION RATE ESR': 'ESR',
  'COMPLETE BLOOD COUNT CBC': 'CBC',
  'COMPLETE BLOOD COUNT CBC WITH PS': 'CBC',
  'COMPLETE BLOOD COUNT CBC WITH P S': 'CBC',
  'CBC WITH PS': 'CBC',
  'CBC WITH P S': 'CBC',
  'BLOOD GROUP ABO RH TYPING': 'Blood Group & Rh',
  'PROTHROMBIN TIME INR': 'Prothrombin Time / INR',
  'ACTIVATED PARTIAL THROMBOPLASTIN TIME APTT': 'APTT',
  'RHEUMATOID FACTOR RA FACTOR QUANTITATIVE': 'Rheumatoid Factor',
  'ANTI STREPTOLYSIN O ASO QUALITATIVE': 'ASO Titre',
  'ANTI NUCLEAR ANTIBODY ANA': 'ANA',
  'ANTI NUCLEAR ANTIBODY FACTOR ANA ANF': 'ANA',
  'HCV ANTIBODY TOTAL': 'Anti-HCV',
  'HEPATITIS B SURFACE ANTIGEN HBSAG': 'HBsAg',
  'HIV 1 2 ANTIBODY': 'HIV 1 & 2',
  'RPR SEROLOGY FOR SYPHILIS': 'VDRL',
  'WIDAL SLIDE AGGLUTINATION': 'Widal Test',
  'MALARIAL PARASITE IDENTIFICATION': 'Malaria Parasite',
  'SALMONELLA TYPHI IGM TYPHI DOT': 'Typhidot IgM',
  'ALANINE AMINO TRANSFERASE ALT SGPT': 'ALT (SGPT)',
  'SGPT ALT ALANINE AMINOTRANSFERASE': 'ALT (SGPT)',
  'ASPARTATE AMINOTRANSFERASE AST SGOT': 'AST (SGOT)',
  'GAMMA GLUTAMYL TRANSFERASE GGT': 'GGT',
  'PROTEIN TOTAL': 'Total Protein',
  'ALBUMIN GLOBULIN RATIO AG': 'A/G Ratio',
  'ALBUMIN GLOBULIN RATIO A G': 'A/G Ratio',
  'ALKALINE PHOSPHATASE ALP': 'Alkaline Phosphatase',
  'CHOLESTEROL TOTAL': 'Cholesterol',
  'CHOLESTEROL HDL': 'HDL Cholesterol',
  'CHOLESTEROL LDL': 'LDL Cholesterol',
  'VLDL VERY LOW DENSITY LIPOPROTEIN': 'VLDL Cholesterol',
  'CHOLESTEROL HDL RATIO': 'Total Cholesterol / HDL Ratio',
  'CREATINE KINASE MB CK MB': 'CK-MB',
  'TROPONIN I': 'Troponin I',
  'TROPONIN T': 'Troponin T',
  'NT PRO BNP N TERMINAL PRO B TYPE NATRIURETIC PEPTIDE': 'NT-proBNP',
  'CEA CARCINO EMBRYONIC ANTIGEN CANCER MARKERS': 'CEA',
  'ALPHA FETO PROTEIN AFP': 'AFP',
  'CA125': 'CA-125',
  'PROSTATE SPECIFIC ANTIGEN TOTAL PSA': 'PSA',
};

const PANEL_ALIASES = {
  'CBC': 'Complete Blood Count (CBC)',
  'COMPLETE BLOOD COUNT CBC': 'Complete Blood Count (CBC)',
  'COMPLETE BLOOD COUNT CBC WITH PS': 'Complete Blood Count (CBC)',
  'COMPLETE BLOOD COUNT CBC WITH P S': 'Complete Blood Count (CBC)',
  'CBC WITH PS': 'Complete Blood Count (CBC)',
  'CBC WITH P S': 'Complete Blood Count (CBC)',
  'KIDNEY FUNCTION TEST KFT': 'Kidney Function Test (KFT)',
  'KIDNEY FUNCTION TEST BASIC': 'Kidney Function Test (KFT)',
  'LIVER FUNCTION TEST LFT': 'Liver Function Test (LFT)',
  'LIVER FUNCTION TEST LFT EXTENDED': 'Liver Function Test (LFT)',
  'LIPID PROFILE': 'Lipid Profile',
  'LIPID PROFILE BASIC': 'Lipid Profile',
  'THYROID PROFILE': 'Thyroid Profile',
  'IRON PROFILE': 'Iron Profile',
  'ELECTROLYTES': 'Electrolytes',
};

// These nested panels are explicitly enumerated in the supplied profile PDF.
// They take precedence over the abbreviated legacy panel definition so that
// the result-entry screen exposes every listed result field.
const PDF_NESTED_PANEL_COMPONENTS = {
  'KIDNEY FUNCTION TEST KFT': [
    'Urea',
    'Creatnine',
    'Uric Acid',
    'Sodium (Na+)',
    'Potassium (K+)',
    'Chloride',
    'Urea/Creatnine Rao',
    'BUN(Blood Urea Nitrogen)',
    'BUN/Creatnine Rao',
  ],
  'KIDNEY FUNCTION TEST KFT BASIC': [
    'Urea',
    'Creatnine',
    'Uric Acid',
    'Sodium (Na+)',
    'Potassium (K+)',
    'Chloride',
    'Urea/Creatnine Rao',
    'BUN(Blood Urea Nitrogen)',
    'BUN/Creatnine Rao',
  ],
};

const componentKey = (value) =>
  String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const sourceByName = () => {
  const index = new Map(SANGAM_TESTS.map((test) => [componentKey(test.name), test]));
  Object.entries(COMPONENT_ALIASES).forEach(([alias, sourceName]) => {
    const source = index.get(componentKey(sourceName));
    if (source) index.set(componentKey(alias), source);
  });
  return index;
};

const makeTestParameters = (testName) => {
  const definition = TEST_PARAMETER_DEFINITIONS[testName];
  if (!definition) return [];

  const sources = sourceByName();
  return definition.map((component, index) => {
    const overrides = typeof component === 'string' ? { name: component } : component;
    const source = sources.get(componentKey(overrides.name));
    return {
      _id: `seed-${componentKey(testName).slice(0, 18)}-${index + 1}`,
      testId: source ? `source-${componentKey(source.name)}` : '',
      name: overrides.name,
      unit: overrides.unit ?? source?.units ?? '',
      referenceRange: overrides.referenceRange ?? source?.range ?? RANGE_TO_VALIDATE,
      inputType: overrides.inputType ?? source?.inputType ?? 'numeric',
      defaultResult: '',
      rate: 0,
      optional: false,
      alertable: overrides.alertable ?? true,
      order: index + 1,
    };
  });
};

const panelByName = () => {
  const index = new Map(SANGAM_PANELS.map((panel) => [componentKey(panel.name), panel]));
  Object.entries(PANEL_ALIASES).forEach(([alias, panelName]) => {
    const panel = index.get(componentKey(panelName));
    if (panel) index.set(componentKey(alias), panel);
  });
  return index;
};

const profileParts = (name) => {
  const text = String(name || '').trim();
  const colon = text.indexOf(':');
  const afterProfileDash = text.match(/\b(?:P(?:R)?OFILE|BASICPROFILE)[^-]*-\s*(.+)$/i)?.[1];
  const liverFunctionParts = text.match(/\bLIVER FUNCTION TEST[^-]*-\s*(?:EXTENDED\s*)?(.+)$/i)?.[1];
  const profileParentheses = text.match(/\bPROFILE\s*\(([^)]+,[^)]+)\)/i)?.[1];
  const componentText =
    (colon >= 0 && text.slice(colon + 1)) ||
    afterProfileDash ||
    liverFunctionParts ||
    profileParentheses ||
    '';

  return componentText
    // A comma separates components in the supplied PDF. A semicolon does too
    // when followed by whitespace; keeping `t(1;19)` intact avoids corrupting
    // cytogenetics notation.
    .split(/,|;\s+/)
    .map((part) => part.replace(/^[\s(]+|[\s)]+$/g, '').trim())
    .filter(Boolean);
};

const makeProfileParameters = (profile, definition) => {
  const sources = sourceByName();
  const panels = panelByName();
  const sourceParameter = (part) => {
    const source = sources.get(componentKey(part));
    return {
      _id: '',
      testId: source ? `source-${componentKey(source.name)}` : '',
      name: source?.name || part,
      unit: source?.units || '',
      referenceRange: source?.range || RANGE_TO_VALIDATE,
      inputType: source?.inputType || 'numeric',
      defaultResult: '',
      rate: 0,
      optional: false,
      alertable: true,
      order: 0,
    };
  };

  // The PDF supplies the authoritative list and order of profile components.
  // Fall back to the legacy title parser only for a user-created profile that
  // does not originate in that PDF.
  const rawParts = definition?.components?.length
    ? definition.components
    : profileParts(profile.name);
  const separatedParts = rawParts.flatMap((part) =>
    // A few rows in the PDF visibly combine a long comma-separated sequence
    // of subtests in one table cell. Break only those long sequences apart;
    // short comma-containing clinical labels remain a single result field.
    part.length > 100 && part.includes(',')
      ? part.split(',').map((item) => item.trim()).filter(Boolean)
      : [part]
  );
  const expandedParts = separatedParts.flatMap((part) => {
    const key = componentKey(part);
    const pdfPanel = PDF_NESTED_PANEL_COMPONENTS[key];
    if (pdfPanel) return pdfPanel;
    const panel = panels.get(key);
    if (panel) return panel.components;
    if (key === 'BILIRUBIN TOTAL DIRECT INDIRECT') {
      return ['Bilirubin Total', 'Bilirubin Direct', 'Bilirubin Indirect'];
    }
    if (key === 'T4 TSH') return ['T4', 'TSH'];
    return [part];
  });

  return expandedParts.map((part, index) => ({
    ...sourceParameter(part),
    _id: `seed-${componentKey(profile.name).slice(0, 18)}-${index + 1}`,
    order: index + 1,
  }));
};

const profileSeed = (test, definition, index) => {
  const profile = { ...test, name: definition.name };
  const parameters = makeProfileParameters(profile, definition);
  return {
    _id: `sg${String(index + 1).padStart(5, '0')}`,
    name: definition.name,
    shortName: '',
    code: definition.code,
    category: 'Profiles',
    testType: parameters.length ? 'multi_parameter' : 'document',
    unit: '',
    inputType: parameters.length ? 'numeric' : 'multiline',
    defaultResult: '',
    referenceRange: '',
    rate: Number(definition.mrp || test.rate || 0),
    mrp: Number(definition.mrp || test.mrp || 0),
    netPrice: Number(definition.netPrice || test.netPrice || 0),
    sample: test.sample || '',
    temperature: test.temperature || '',
    method: test.method || '',
    cutoffTime: test.cutoffTime || '',
    reportedOn: test.reportedOn || '',
    optional: false,
    alertable: true,
    orderable: true,
    status: 'active',
    order: index + 1,
    note: definition.components.length
      ? `PDF profile: ${definition.listedComponentCount} listed component${definition.listedComponentCount === 1 ? '' : 's'}.`
      : 'The PDF does not list individual components. Enter the laboratory finding as a narrative result.',
    parameters,
    source: 'categorized_test_profiles.pdf',
    listedComponentCount: definition.listedComponentCount,
  };
};

const seed = () => {
  // Only retain entries backed by both Net and MRP values in the supplied
  // price list. This excludes the older, unpriced seed records.
  const priceListTests = SANGAM_TESTS.filter(
    (test) =>
      Object.hasOwn(test || {}, 'netPrice') &&
      Object.hasOwn(test || {}, 'mrp') &&
      Number.isFinite(Number(test.netPrice)) &&
      Number.isFinite(Number(test.mrp))
  );
  let profileIndex = 0;
  const tests = priceListTests.map((test, index) => {
    if (test.category === 'Profiles') {
      const definition = PDF_PROFILE_DEFINITIONS[profileIndex++];
      if (!definition) throw new Error('The PDF profile seed is incomplete.');
      return profileSeed(test, definition, index);
    }
    const parameters = makeTestParameters(test.name);
    const entry = {
      _id: `sg${String(index + 1).padStart(5, '0')}`,
      name: test.name,
      shortName: '',
      code: '',
      category: test.category || 'Biochemistry',
      testType: parameters.length ? 'multi_parameter' : 'single_parameter',
      unit: test.units || '',
      inputType: 'numeric',
      defaultResult: '',
      referenceRange: test.range || '',
      rate: Number(test.rate || 0) || 0,
      mrp: test.mrp || 0,
      netPrice: test.netPrice || 0,
      sample: test.sample || '',
      temperature: test.temperature || '',
      method: test.method || '',
      cutoffTime: test.cutoffTime || '',
      reportedOn: test.reportedOn || '',
      optional: false,
      alertable: true,
      orderable: true,
      status: 'active',
      order: index + 1,
      note: '',
      parameters,
    };
    return entry;
  });

  if (profileIndex !== PDF_PROFILE_DEFINITIONS.length) {
    throw new Error('The price-list and PDF profile counts do not match.');
  }
  return tests;
};

const migrate = (tests, savedVersion) => {
  // Version 5 seeded the same profiles from their long, comma-separated
  // titles. Align those records to the supplied PDF while retaining all
  // non-profile catalogue edits.
  let profileIndex = 0;
  return tests.map((test) => {
    // Upgrade only untouched generated lists, preserving laboratory edits.
    const oldComponents = savedVersion === 7 && test.name === 'COMPLETE BLOOD COUNT (CBC)'
      ? CBC_RESULT_COMPONENTS
      : (savedVersion === 7 || savedVersion === 8 || savedVersion === 9) &&
        test.name === 'COMPLETE BLOOD COUNT (CBC) WITH P/S'
      ? [...CBC_RESULT_COMPONENTS, { name: 'Peripheral Smear', inputType: 'text' }]
      : (savedVersion === 7 || savedVersion === 8) &&
        test.name === 'COMPLETE HAEMOGRAM WITHOUT PS (CBC+ESR)'
      ? [...CBC_RESULT_COMPONENTS, 'ESR']
      : null;
    if (oldComponents && test.parameters?.length === oldComponents.length) {
      const sources = sourceByName();
      const untouched = oldComponents.every((component, index) => {
        const definition = typeof component === 'string' ? { name: component } : component;
        const source = sources.get(componentKey(definition.name));
        const parameter = test.parameters[index];
        return parameter.name === definition.name &&
          parameter.unit === (definition.unit ?? source?.units ?? '') &&
          parameter.referenceRange === (definition.referenceRange ?? source?.range ?? RANGE_TO_VALIDATE) &&
          parameter.inputType === (definition.inputType ?? source?.inputType ?? 'numeric') &&
          parameter.defaultResult === '' && parameter.rate === 0 &&
          parameter.optional === false && parameter.alertable === true && parameter.order === index + 1 &&
          parameter._id === `seed-${componentKey(test.name).slice(0, 18)}-${index + 1}`;
      });
      if (untouched) return { ...test, parameters: makeTestParameters(test.name) };
    }
    // Version 7 introduced result fields for the CBC/haemogram services.
    // Only fill genuinely empty records: any laboratory-edited parameter list
    // remains the source of truth and is never overwritten by a migration.
    if (
      TEST_PARAMETER_DEFINITIONS[test.name] &&
      !(test.parameters || []).length &&
      /^sg\d+$/.test(test._id || '')
    ) {
      const parameters = makeTestParameters(test.name);
      return {
        ...test,
        testType: 'multi_parameter',
        parameters,
      };
    }
    if (test.category === 'Profiles') {
      const definition = PDF_PROFILE_DEFINITIONS[profileIndex++];
      if (definition && test.source !== 'categorized_test_profiles.pdf') {
        return profileSeed(test, definition, test.order ? test.order - 1 : 0);
      }
    }
    // Repair the previously generated LFT ALP entry only when its range is
    // still the original placeholder; retain any lab-entered configuration.
    if (test.name?.startsWith('LIVER FUNCTION TEST (LFT) - Extended') && test.parameters?.length) {
      let changed = false;
      const parameters = test.parameters.map((parameter) => {
        if (componentKey(parameter.name) === 'ALBUMIN GLOBULIN RATIO A G' && !parameter.unit &&
            parameter.referenceRange === RANGE_TO_VALIDATE) {
          const source = sourceByName().get('A G RATIO');
          if (source) {
            changed = true;
            return { ...parameter, name: source.name, unit: source.units || '', referenceRange: source.range || RANGE_TO_VALIDATE };
          }
        }
        if (componentKey(parameter.name) !== 'ALKALINE PHOSPHATASE ALP' || parameter.unit ||
            parameter.referenceRange !== 'Reference range not stated in supplied price list — laboratory validation required.') return parameter;
        const source = sourceByName().get('ALKALINE PHOSPHATASE');
        if (!source) return parameter;
        changed = true;
        return { ...parameter, name: source.name, unit: source.units || '', referenceRange: source.range || RANGE_TO_VALIDATE };
      });
      if (changed) return { ...test, parameters };
    }
    if (test.category !== 'Profiles' || (test.parameters || []).length) return test;
    const parameters = makeProfileParameters(test);
    return parameters.length
      ? { ...test, testType: 'multi_parameter', parameters }
      : test;
  });
};

let cache = null;

const read = () => {
  if (cache) return cache;
  try {
    const saved = JSON.parse(localStorage.getItem(CATALOGUE_STORAGE_KEY) || 'null');
    if (saved && Array.isArray(saved.tests)) {
      cache = migrate(saved.tests, saved.version);
      if (saved.version !== CATALOGUE_VERSION || cache.some((test, index) => test !== saved.tests[index])) {
        write(cache);
      }
      return cache;
    }
  } catch {}
  cache = seed();
  write(cache);
  return cache;
};

function write(tests) {
  cache = tests;
  try {
    localStorage.setItem(
      CATALOGUE_STORAGE_KEY,
      JSON.stringify({ version: CATALOGUE_VERSION, tests })
    );
  } catch (err) {
    console.warn('Unable to persist catalogue', err);
  }
}

const readCategoryOrder = () => {
  try {
    return JSON.parse(localStorage.getItem(ORDER_KEY) || '[]');
  } catch {
    return [];
  }
};

const categoryNames = () => {
  const names = [];
  read().forEach((test) => {
    if (test.category && !names.includes(test.category)) names.push(test.category);
  });
  const saved = readCategoryOrder().filter((name) => names.includes(name));
  const rest = names.filter((name) => !saved.includes(name));
  return [...saved, ...rest];
};

const view = (test) => ({
  ...test,
  id: test._id,
  parameterCount: (test.parameters || []).length,
});

export const catalogueStore = {
  all: () => read(),

  categories() {
    const tests = read();
    const categories = categoryNames().map((name, index) => {
      const inCategory = tests.filter((t) => t.category === name);
      return {
        name,
        order: index + 1,
        catalogueTestCount: inCategory.length,
        nestedParameterCount: inCategory.reduce(
          (sum, t) => sum + (t.parameters || []).length,
          0
        ),
      };
    });
    return {
      categories,
      totals: {
        catalogueTests: tests.length,
        nestedParameters: tests.reduce((sum, t) => sum + (t.parameters || []).length, 0),
      },
    };
  },

  list(category = 'All', params = {}) {
    let tests = read().filter((t) => category === 'All' || t.category === category);
    const search = String(params.search || '').trim().toLowerCase();
    if (search) {
      tests = tests.filter((t) =>
        [t.name, t.shortName, t.code, t.category].some((v) =>
          String(v || '').toLowerCase().includes(search)
        )
      );
    }
    if (params.testType && params.testType !== 'all') {
      tests = tests.filter((t) => t.testType === params.testType);
    }
    if (params.status && params.status !== 'all') {
      tests = tests.filter((t) => t.status === params.status);
    }
    tests = [...tests].sort((a, b) => (a.order || 0) - (b.order || 0));
    const limit = Number(params.limit) || 25;
    const page = Number(params.page) || 1;
    const total = tests.length;
    const pages = Math.max(1, Math.ceil(total / limit));
    return {
      tests: tests.slice((page - 1) * limit, page * limit).map(view),
      pagination: { page, limit, total, pages },
    };
  },

  get(id) {
    const test = read().find((t) => t._id === id);
    if (!test) throw new Error('Test not found');
    return view(test);
  },

  create(category, payload) {
    const tests = read();
    if (tests.some((t) => normaliseName(t.name) === normaliseName(payload.name))) {
      throw new Error('A test with this name already exists');
    }
    const entry = {
      ...payload,
      _id: makeId(),
      category: payload.category || category || 'Biochemistry',
      order: tests.length + 1,
      parameters: (payload.parameters || []).map((p, index) => ({
        ...p,
        _id: p._id || makeId(),
        order: index + 1,
      })),
    };
    write([...tests, entry]);
    return view(entry);
  },

  update(id, payload) {
    const tests = read();
    const index = tests.findIndex((t) => t._id === id);
    if (index < 0) throw new Error('Test not found');
    const entry = {
      ...tests[index],
      ...payload,
      _id: id,
      parameters: (payload.parameters || tests[index].parameters || []).map((p, i) => ({
        ...p,
        _id: p._id || makeId(),
        order: i + 1,
      })),
    };
    const next = [...tests];
    next[index] = entry;
    write(next);
    return view(entry);
  },

  remove(id) {
    write(read().filter((t) => t._id !== id));
    return { deleted: true };
  },

  reorderCategories(names = []) {
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(names));
    } catch {}
    return this.categories();
  },

  reorderTests(category, orderedIds = []) {
    const tests = read();
    const position = new Map(orderedIds.map((id, index) => [id, index + 1]));
    write(
      tests.map((t) =>
        position.has(t._id) && (category === 'All' || t.category === category)
          ? { ...t, order: position.get(t._id) }
          : t
      )
    );
    return { updated: orderedIds.length };
  },

  reorderParameters(testId, orderedIds = []) {
    const test = this.get(testId);
    const order = new Map(orderedIds.map((id, index) => [id, index + 1]));
    const parameters = [...test.parameters]
      .sort((a, b) => (order.get(a._id) || 999) - (order.get(b._id) || 999))
      .map((p, i) => ({ ...p, order: i + 1 }));
    return this.update(testId, { ...test, parameters });
  },

  addParameter(testId, payload) {
    const test = this.get(testId);
    return this.update(testId, {
      ...test,
      testType: 'multi_parameter',
      parameters: [...test.parameters, { ...payload, _id: makeId() }],
    });
  },

  updateParameter(testId, paramId, payload) {
    const test = this.get(testId);
    return this.update(testId, {
      ...test,
      parameters: test.parameters.map((p) =>
        p._id === paramId ? { ...p, ...payload, _id: paramId } : p
      ),
    });
  },

  removeParameter(testId, paramId) {
    const test = this.get(testId);
    return this.update(testId, {
      ...test,
      parameters: test.parameters.filter((p) => p._id !== paramId),
    });
  },

  // Flat list in the shape the booking and report screens expect.
  flatTests() {
    return read()
      .filter((t) => t.testType !== 'multi_parameter' && t.status !== 'inactive')
      .map((t) => ({
        _id: t._id,
        name: t.name,
        category: t.category,
        unit: t.unit || '',
        referenceRange: t.referenceRange || '',
        rate: Number(t.rate || 0),
        alertable: t.alertable !== false,
        inputType: t.inputType,
      }));
  },

  // Bookable tests stay inside their category. Multi-parameter profiles are
  // selected and billed once as a parent test, then expanded into their own
  // component rows by the booking workflow.
  groups() {
    const tests = read().filter((t) => t.status !== 'inactive');
    const asTest = (t) => ({
      _id: t._id,
      id: t._id,
      name: t.name,
      category: t.category,
      unit: t.unit || '',
      range: t.referenceRange || '',
      referenceRange: t.referenceRange || '',
      rate: Number(t.rate || 0),
      alertable: t.alertable !== false,
      inputType: t.inputType,
      order: t.order,
    });
    const categories = categoryNames().map((name, index) => ({
      _id: `group-${name}`,
      name,
      order: index + 1,
      category: name,
      tests: tests
        .filter((t) => t.category === name)
        .sort((a, b) => (a.order || 0) - (b.order || 0))
        .map((test) => ({
          ...asTest(test),
          testType: test.testType,
          parameters: (test.parameters || []).map((p) => ({
            ...p,
            unit: p.unit || '',
            referenceRange: p.referenceRange || '',
            range: p.referenceRange || '',
            inputType: p.inputType || 'numeric',
            alertable: p.alertable !== false,
          })),
        })),
    }));
    return categories.filter((g) => g.tests.length);
  },
};
