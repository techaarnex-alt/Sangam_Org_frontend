// Transport boundary for the Sangam Pathology API. Server response envelopes
// are unwrapped here, so screens work with data objects and arrays directly.
export const SESSION_KEY = 'sangam-session';
export const TOKEN_KEY = 'sangam-token';

const configuredBaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';
export const API_BASE_URL = configuredBaseUrl.replace(/\/$/, '');

const readToken = () => {
  try { return sessionStorage.getItem(TOKEN_KEY) || ''; }
  catch { return ''; }
};

const query = (params = {}) => {
  const value = new URLSearchParams();
  Object.entries(params).forEach(([key, item]) => {
    if (item === undefined || item === null || item === '') return;
    if (Array.isArray(item)) item.forEach((entry) => value.append(key, entry));
    else value.set(key, String(item));
  });
  return value.size ? `?${value}` : '';
};

const makeError = (message, response, payload) => {
  const error = new Error(message || 'The server could not complete this request.');
  error.status = response?.status;
  error.code = payload?.error?.code;
  error.details = payload?.error?.details;
  return error;
};

const request = async (path, { method = 'GET', body, params, headers = {} } = {}) => {
  const token = readToken();
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}${query(params)}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw makeError('Cannot reach the Sangam Pathology server. Confirm that the backend is running and VITE_API_URL is correct.');
  }

  const payload = response.headers.get('content-type')?.includes('application/json')
    ? await response.json()
    : null;
  if (!response.ok || !payload?.success) {
    if (response.status === 401) {
      try { sessionStorage.removeItem(TOKEN_KEY); } catch {}
    }
    throw makeError(payload?.message || `Request failed (${response.status})`, response, payload);
  }
  const data = payload.data;
  if (data && typeof data === 'object') {
    Object.defineProperties(data, {
      _apiMessage: { value: payload.message, enumerable: false, configurable: true },
      _apiMeta: { value: payload.meta, enumerable: false, configurable: true },
      ...(payload.meta?.pagination
        ? { pagination: { value: payload.meta.pagination, enumerable: false, configurable: true } }
        : {}),
    });
  }
  return data;
};

const id = (value) => encodeURIComponent(String(value));
const parameterPath = (testId, paramId, suffix = '') =>
  `/test-catalogue/tests/${id(testId)}/parameters/${id(paramId)}${suffix}`;

export const api = {
  request,

  // Authentication and profile
  async login(identifier, password) {
    const result = await request('/auth/login', {
      method: 'POST',
      body: { ...(String(identifier).includes('@') ? { email: identifier } : { username: identifier }), password },
    });
    if (!result?.token || !result?.user) throw new Error('The server returned an incomplete login response.');
    try {
      sessionStorage.setItem(TOKEN_KEY, result.token);
      sessionStorage.setItem(SESSION_KEY, 'active');
    } catch {}
    return result;
  },
  getMe: () => request('/me'),
  updateProfile: (body) => request('/auth/profile', { method: 'PATCH', body }),
  forgetPassword: (body) => request('/auth/forget-password', { method: 'POST', body }),
  resetPassword: (body) => request('/auth/reset-password', { method: 'POST', body }),
  async logout() {
    try { await request('/auth/logout', { method: 'POST' }); }
    finally {
      try { [TOKEN_KEY, SESSION_KEY].forEach((key) => sessionStorage.removeItem(key)); } catch {}
    }
  },

  // Patients
  getPatients: (params) => request('/patients', { params }),
  getPatient: (patientId) => request(`/patients/${id(patientId)}`),
  createPatient: (body) => request('/patients', { method: 'POST', body }),
  updatePatient: (patientId, body) => request(`/patients/${id(patientId)}`, { method: 'PATCH', body }),

  // Doctors
  getDoctors: (params) => request('/doctors', { params }),
  createDoctor: (body) => request('/doctors', { method: 'POST', body }),
  updateDoctor: (doctorId, body) => request(`/doctors/${id(doctorId)}`, { method: 'PATCH', body }),
  getDoctorEarnings: (doctorId, params) => request(`/doctors/${id(doctorId)}/earnings`, { params }),

  // Flat tests and groups
  getTests: (params) => request('/tests', { params }),
  getTest: (testId) => request(`/tests/${id(testId)}`),
  createTest: (body) => request('/tests', { method: 'POST', body }),
  updateTest: (testId, body) => request(`/tests/${id(testId)}`, { method: 'PATCH', body }),
  deleteTest: (testId) => request(`/tests/${id(testId)}`, { method: 'DELETE' }),
  getTestGroups: () => request('/test-groups'),
  createTestGroup: (body) => request('/test-groups', { method: 'POST', body }),

  // Catalogue
  getCatalogueCategories: () => request('/test-catalogue/categories'),
  getCatalogueTests: (category = 'All', params) => request(`/test-catalogue/categories/${id(category)}/tests`, { params }),
  getCatalogueTest: (testId) => request(`/test-catalogue/tests/${id(testId)}`),
  createCatalogueTest: (category, body) => request(`/test-catalogue/categories/${id(category)}/tests`, { method: 'POST', body }),
  updateCatalogueTest: (testId, body) => request(`/test-catalogue/tests/${id(testId)}`, { method: 'PUT', body }),
  deleteCatalogueTest: (testId) => request(`/test-catalogue/tests/${id(testId)}`, { method: 'DELETE' }),
  reorderCatalogueCategories: (orderedCategoryNames) => request('/test-catalogue/categories/reorder', { method: 'PUT', body: { orderedCategoryNames } }),
  reorderCategoryTests: (category, orderedTestIds) => request(`/test-catalogue/categories/${id(category)}/reorder`, { method: 'PUT', body: { orderedTestIds } }),
  reorderTestParameters: (testId, orderedParamIds) => request(`/test-catalogue/tests/${id(testId)}/parameters/reorder`, { method: 'PUT', body: { orderedParamIds } }),
  addCatalogueParameter: (testId, body) => request(`/test-catalogue/tests/${id(testId)}/parameters`, { method: 'POST', body }),
  updateCatalogueParameter: (testId, paramId, body) => request(`/test-catalogue/tests/${id(testId)}/parameters/${id(paramId)}`, { method: 'PUT', body }),
  removeCatalogueParameter: (testId, paramId) => request(`/test-catalogue/tests/${id(testId)}/parameters/${id(paramId)}`, { method: 'DELETE' }),

  // Reports and documents
  getReports: (params) => request('/reports', { params }),
  getReport: (reportId) => request(`/reports/${id(reportId)}`),
  createReport: (body) => request('/reports', { method: 'POST', body }),
  updateReport: (reportId, body) => request(`/reports/${id(reportId)}`, { method: 'PATCH', body }),
  saveResults: (reportId, body) => request(`/reports/${id(reportId)}/results`, { method: 'PATCH', body }),
  finalizeReport: (reportId, body = {}) => request(`/reports/${id(reportId)}/finalize`, { method: 'POST', body }),
  reopenReport: (reportId, body) => request(`/reports/${id(reportId)}/reopen`, { method: 'POST', body }),
  reorderReportItems: (reportId, orderedItemIds) => request(`/reports/${id(reportId)}/reorder`, { method: 'PUT', body: { orderedItemIds } }),
  requestReportDocument: (reportId, body = {}) => request(`/reports/${id(reportId)}/documents`, { method: 'POST', body }),
  previewResults: (reportId, body) => request(`/reports/${id(reportId)}/results/preview`, { method: 'POST', body }),
  applyApprovedFormulas: (reportId, body) => request(`/reports/${id(reportId)}/results/apply-approved-formulas`, { method: 'POST', body }),
  getFormulaPreviews: (reportId) => request(`/reports/${id(reportId)}/results/formula-previews`),
  saveCalculationInputs: (reportId, body) => request(`/reports/${id(reportId)}/results/calculation-inputs`, { method: 'PATCH', body }),
  getDocumentDownload: (documentId) => request(`/documents/${id(documentId)}/download`),

  // Billing, laboratory, dashboard and health
  getInvoices: (params) => request('/invoices', { params }),
  createInvoice: (body) => request('/invoices', { method: 'POST', body }),
  recordPayment: (invoiceId, body) => request(`/invoices/${id(invoiceId)}/payments`, { method: 'POST', body }),
  getBillingSummary: (params) => request('/billing/summary', { params }),
  getDashboardStats: () => request('/dashboard/stats'),
  getReportNotifications: () => request('/dashboard/report-notifications'),
  getLaboratory: () => request('/laboratory'),
  updateLaboratory: (body) => request('/laboratory', { method: 'PATCH', body }),
  getHealth: () => request('/health'),
  getResultOptionTemplates: () => request('/result-option-templates'),

  // Formula management
  getFormulas: () => request('/formulas'),
  getFormula: (formulaId) => request(`/formulas/${id(formulaId)}`),
  createFormula: (body) => request('/formulas', { method: 'POST', body }),
  validateFormula: (body) => request('/formulas/validate', { method: 'POST', body }),
  previewFormula: (body) => request('/formulas/preview', { method: 'POST', body }),
  importFormulaDraft: (formulaId) => request(`/formulas/${id(formulaId)}/import-draft`, { method: 'POST' }),
  getFormulaUsages: (formulaId) => request(`/formulas/${id(formulaId)}/usages`),
  getFormulaActivationImpact: (formulaId, version) => request(`/formulas/${id(formulaId)}/activation-impact/${id(version)}`),
  getFormulaVersions: (formulaId) => request(`/formulas/${id(formulaId)}/versions`),
  updateFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}`, { method: 'PATCH', body }),
  validateFormulaVersion: (formulaId, body) => request(`/formulas/${id(formulaId)}/validate`, { method: 'POST', body }),
  previewFormulaVersion: (formulaId, body) => request(`/formulas/${id(formulaId)}/preview`, { method: 'POST', body }),
  approveFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}/approve`, { method: 'POST', body }),
  activateFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}/activate`, { method: 'POST', body }),
  deactivateFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}/deactivate`, { method: 'POST', body }),
  restoreFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}/restore`, { method: 'POST', body }),

  // Parameter configuration (result controls, options and formula bindings)
  getParameterResultConfig: (testId, paramId) => request(parameterPath(testId, paramId, '/result-config')),
  getFormulaSuggestions: (testId, paramId) => request(parameterPath(testId, paramId, '/formula-suggestions')),
  getDependencyCandidates: (testId, paramId) => request(parameterPath(testId, paramId, '/dependency-candidates')),
  getFormulaConfig: (testId, paramId) => request(parameterPath(testId, paramId, '/formula-config')),
  updateParameterResultConfig: (testId, paramId, body) => request(parameterPath(testId, paramId, '/result-config'), { method: 'PATCH', body }),
  getResultOptions: (testId, paramId) => request(parameterPath(testId, paramId, '/result-options')),
  addResultOption: (testId, paramId, body) => request(parameterPath(testId, paramId, '/result-options'), { method: 'POST', body }),
  updateResultOption: (testId, paramId, optionId, body) => request(parameterPath(testId, paramId, `/result-options/${id(optionId)}`), { method: 'PATCH', body }),
  removeResultOption: (testId, paramId, optionId, body) => request(parameterPath(testId, paramId, `/result-options/${id(optionId)}`), { method: 'DELETE', body }),
  reorderResultOptions: (testId, paramId, body) => request(parameterPath(testId, paramId, '/result-options/reorder'), { method: 'PUT', body }),
  updateParameterConfigurationDraft: (testId, paramId, body) => request(parameterPath(testId, paramId, '/configuration-draft'), { method: 'PATCH', body }),
  updateParameterFormulaConfig: (testId, paramId, body) => request(parameterPath(testId, paramId, '/formula-config'), { method: 'PATCH', body }),
  approveParameterConfiguration: (testId, paramId, body) => request(parameterPath(testId, paramId, '/approve-config'), { method: 'POST', body }),
};
