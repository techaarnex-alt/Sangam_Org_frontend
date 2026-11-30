import { SANGAM_TESTS, SANGAM_PANELS } from '../data/sangamCatalogue';

export const STORAGE_KEY = 'sangam-pathology-workflow-v1';
export const CATALOGUE_STORAGE_KEY = 'sangam-test-catalogue-v1';
export const CREDENTIALS_STORAGE_KEY = 'sangam-credentials-v1';
export const LEGACY_STORAGE_KEY = 'sangamRkWorkflow';
export const CATALOGUE_VERSION = 3;

export const ID_PREFIX = 'SD';
export const REPORT_PREFIX = 'SD-R';

export const SAMPLE_TYPES = [
  'Blood',
  'Body Fluid',
  'Bone Marrow',
  'Cytology',
  'Other Specimens',
  'Pus / Discharge',
  'Semen',
  'Skin / Hair / Nail',
  'Sputum',
  'Stool',
  'Swab',
  'Tissue / Biopsy',
  'Urine',
];

export const LAB_NAME = 'New Sangam Diagnostic Centre';
export const LAB_SHORT_NAME = 'Sangam';
export const LAB_CODE = 'SDC';
export const LAB_ADDRESS =
  'TCV Shop No. 63, Opp. RML Hospital, Vibhuti Khand, Gomti Nagar, Lucknow - 226010';

export const DEFAULT_USER = {
  id: 'sangam-admin',
  name: 'Raj Kumar Shukla',
  username: 'admin',
  email: 'newsangam072@gmail.com',
  role: 'administrator',
  laboratory: {
    _id: 'sangam-laboratory',
    name: LAB_NAME,
    code: LAB_CODE,
    address: LAB_ADDRESS,
    phones: ['0522-3189685', '9452679795'],
    email: 'newsangam072@gmail.com',
    medicalCertificate: 'CMEE25136741',
    authorisedSignatory: 'Dr. Abha Mishra, MBBS, MD, PATH',
    registrationDetails: 'Registration No. RMEE2444161 · valid 04 September 2025 to 03 September 2030',
    letterheadAssetUrl: '/report.jpeg',
    watermarkAssetUrl: '',
    timezone: 'Asia/Kolkata',
    isActive: true,
  },
};

export const DEFAULT_DOCTORS = [];
export const TESTS = SANGAM_TESTS;

// Booking groups: each panel (LFT, KFT, ...) first, then every catalogue category.
export const GROUP_CATEGORIES = {};

const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-');
const panelGroups = SANGAM_PANELS.map((panel, index) => ({
  id: slug(panel.name),
  name: panel.name,
  order: index + 1,
  category: panel.category,
  tests: panel.components,
}));
const categoryNames = [];
SANGAM_TESTS.forEach((test) => {
  if (test.category && !categoryNames.includes(test.category)) categoryNames.push(test.category);
});
const categoryGroups = categoryNames.map((name, index) => ({
  id: slug(name),
  name,
  order: panelGroups.length + index + 1,
  category: name,
  tests: SANGAM_TESTS.filter((test) => test.category === name).map((test) => test.name),
}));
export const TEST_GROUPS = [...panelGroups, ...categoryGroups];
export const CATALOGUE_CATEGORIES = categoryNames;

export const DEFAULT_LAB_PROFILE = {
  name: LAB_NAME,
  tagline: 'Pathology & Healthcare Diagnostic Centre',
  address: LAB_ADDRESS,
  phones: ['0522-3189685', '9452679795'],
  email: 'newsangam072@gmail.com',
  certificateNumber: 'CMEE25136741',
  registrationNumber: 'RMEE2444161',
  registrationAuthority:
    'Registration No. RMEE2444161 · valid 04 September 2025 to 03 September 2030',
  signatory: {
    name: 'Dr. Abha Mishra',
    degrees: 'MBBS, MD, PATH',
    designation: 'Pathologist',
  },
  authorisedSignatory: 'Dr. Abha Mishra, MBBS, MD, PATH',
};
