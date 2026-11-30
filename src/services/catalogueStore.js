// Browser-local test catalogue for New Sangam Diagnostic Centre.
// It mirrors the nested catalogue structure of the original React app
// (categories -> tests -> parameters) without needing a server.
import {
  CATALOGUE_STORAGE_KEY,
  CATALOGUE_VERSION,
} from '../constants';
import { SANGAM_TESTS, SANGAM_PANELS } from '../data/sangamCatalogue';

const ORDER_KEY = 'sangam-category-order-v1';
const normaliseName = (value) =>
  String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

const makeId = () =>
  `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const seed = () => {
  const byName = new Map();
  const tests = SANGAM_TESTS.map((test, index) => {
    const entry = {
      _id: `sg${String(index + 1).padStart(5, '0')}`,
      name: test.name,
      shortName: '',
      code: '',
      category: test.category || 'Biochemistry',
      testType: 'single_parameter',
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
      parameters: [],
    };
    byName.set(normaliseName(test.name), entry);
    return entry;
  });

  SANGAM_PANELS.forEach((panel, index) => {
    const parameters = panel.components.map((component, paramIndex) => {
      const source = byName.get(normaliseName(component));
      return {
        _id: `${panel.name}-${paramIndex}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name: component,
        testId: source?._id || '',
        unit: source?.unit || '',
        referenceRange: source?.referenceRange || '',
        rate: source?.rate || 0,
        inputType: 'numeric',
        defaultResult: '',
        optional: false,
        order: paramIndex + 1,
      };
    });
    tests.push({
      _id: `sgp${String(index + 1).padStart(3, '0')}`,
      name: panel.name,
      shortName: '',
      code: '',
      category: panel.category,
      testType: 'multi_parameter',
      unit: '',
      inputType: 'numeric',
      defaultResult: '',
      referenceRange: '',
      rate: parameters.reduce((sum, p) => sum + Number(p.rate || 0), 0),
      optional: false,
      alertable: true,
      orderable: true,
      status: 'active',
      order: tests.length + 1,
      note: '',
      parameters,
    });
  });
  return tests;
};

let cache = null;

const read = () => {
  if (cache) return cache;
  try {
    const saved = JSON.parse(localStorage.getItem(CATALOGUE_STORAGE_KEY) || 'null');
    if (saved && saved.version === CATALOGUE_VERSION && Array.isArray(saved.tests)) {
      cache = saved.tests;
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
      }));
  },

  // Booking groups: panels first (LFT, KFT, ...), then each category.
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
      order: t.order,
    });
    const panels = tests
      .filter((t) => t.testType === 'multi_parameter')
      .map((panel, index) => ({
        _id: `group-${panel._id}`,
        name: panel.name,
        order: index + 1,
        category: panel.category,
        tests: (panel.parameters || []).map((p) => ({
          _id: p.testId || p._id,
          id: p.testId || p._id,
          name: p.name,
          category: panel.name,
          unit: p.unit || '',
          range: p.referenceRange || '',
          referenceRange: p.referenceRange || '',
          rate: Number(p.rate || 0),
          alertable: true,
          order: p.order,
        })),
      }));
    const categories = categoryNames().map((name, index) => ({
      _id: `group-${name}`,
      name,
      order: panels.length + index + 1,
      category: name,
      tests: tests
        .filter((t) => t.category === name && t.testType !== 'multi_parameter')
        .sort((a, b) => (a.order || 0) - (b.order || 0))
        .map(asTest),
    }));
    return [...panels, ...categories].filter((g) => g.tests.length);
  },
};
