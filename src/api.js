// Keep response normalization and authentication in one transport boundary.
import { API_BASE_URL, transport, loginSession, logoutSession, getAccessToken, subscribeSession, requireSignIn } from './session';

export { API_BASE_URL };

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

const pendingReads = new Map();
const pendingWrites = new Map();
const ambiguousWrites = new Map();

subscribeSession(({ status }) => {
  if (status !== 'signed-out') return;
  pendingReads.clear();
  pendingWrites.clear();
  ambiguousWrites.clear();
});

const publicPaths = new Set(['/health', '/auth/forget-password']);

const sendRequest = async (url, options, sessionPublic, writeKey) => {
  const { method = 'GET', body, headers = {}, signal } = options;
  let response;
  try {
    response = await transport.request({
      url, method, data: body, sessionPublic, signal,
      headers: { ...headers, ...(writeKey ? { 'Idempotency-Key': writeKey } : {}) },
    });
  } catch (cause) {
    if (cause.code === 'SESSION_CANCELLED' || cause.code === 'ERR_CANCELED') throw cause;
    if (writeKey && (!cause.response || cause.response.status >= 500)) {
      throw Object.assign(new Error('The server could not confirm this change. Check the saved record before submitting again.'), {
        code: 'WRITE_OUTCOME_UNKNOWN', status: cause.response?.status,
      });
    }
    const failure = cause.response;
    throw makeError(failure?.data?.message || 'Cannot reach the Sangam Pathology server.', failure, failure?.data);
  }

  const payload = response.data;
  if (!payload?.success) throw makeError(payload?.message || 'The server could not complete this request.', response, payload);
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

const request = (path, options = {}) => {
  const url = path + query(options.params);
  const { method = 'GET', body, headers } = options;
  const sessionPublic = publicPaths.has(path) || (path === '/auth/reset-password' && !body?.oldPassword);

  if (method !== 'GET' && !sessionPublic && !options.readOnly) {
    const signature = JSON.stringify([method, url, body]);
    const pending = pendingWrites.get(signature);
    if (pending) return pending;
    const key = ambiguousWrites.get(signature) || crypto.randomUUID();
    const write = sendRequest(url, options, false, key).then((result) => {
      if (pendingWrites.get(signature) === write) {
        ambiguousWrites.delete(signature);
        pendingReads.clear();
      }
      return result;
    }).catch((error) => {
      if (pendingWrites.get(signature) === write &&
          (error.code === 'WRITE_OUTCOME_UNKNOWN' || error.code === 'DUPLICATE_REQUEST')) {
        ambiguousWrites.set(signature, key);
      }
      throw error;
    }).finally(() => {
      if (pendingWrites.get(signature) === write) pendingWrites.delete(signature);
    });
    pendingWrites.set(signature, write);
    return write;
  }

  if (options.fresh || method !== 'GET' || body !== undefined || (headers && Object.keys(headers).length)) {
    return sendRequest(url, options, sessionPublic);
  }
  const key = getAccessToken() + ':' + url;
  const pending = pendingReads.get(key);
  if (pending) return pending;
  const read = sendRequest(url, options, sessionPublic).finally(() => {
    if (pendingReads.get(key) === read) pendingReads.delete(key);
  });
  pendingReads.set(key, read);
  return read;
};

const id = (value) => encodeURIComponent(String(value));
const parameterPath = (testId, paramId, suffix = '') =>
  `/test-catalogue/tests/${id(testId)}/parameters/${id(paramId)}${suffix}`;

export const api = {
  request,

  // Authentication and profile
  login: loginSession,
  getMe: () => request('/me'),
  updateProfile: (body) => request('/auth/profile', { method: 'PATCH', body }),
  forgetPassword: (body) => request('/auth/forget-password', { method: 'POST', body }),
  async resetPassword(body) {
    const result = await request('/auth/reset-password', { method: 'POST', body });
    if (body.oldPassword) requireSignIn();
    return result;
  },
  logout: logoutSession,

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
  getCatalogueCategories: (options) => request('/test-catalogue/categories', options),
  getCatalogueTests: (category = 'All', params, options) => request(`/test-catalogue/categories/${id(category)}/tests`, { ...options, params }),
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
  getCurrentReportLayout: (reportId) => request('/reports/' + id(reportId) + '/current-layout'),
  getReport: (reportId) => request(`/reports/${id(reportId)}`),
  createReport: (body) => request('/reports', { method: 'POST', body }),
  updateReport: (reportId, body) => request(`/reports/${id(reportId)}`, { method: 'PATCH', body }),
  amendReport: (reportId, body) => request(`/reports/${id(reportId)}/amend`, { method: 'PATCH', body }),
  saveResults: (reportId, body) => request(`/reports/${id(reportId)}/results`, { method: 'PATCH', body }),
  finalizeReport: (reportId, body = {}) => request(`/reports/${id(reportId)}/finalize`, { method: 'POST', body }),
  reopenReport: (reportId, body) => request(`/reports/${id(reportId)}/reopen`, { method: 'POST', body }),
  reorderReportItems: (reportId, orderedItemIds) => request(`/reports/${id(reportId)}/reorder`, { method: 'PUT', body: { orderedItemIds } }),
  requestReportDocument: (reportId, body = {}) => request(`/reports/${id(reportId)}/documents`, { method: 'POST', body }),
  previewResults: (reportId, body, signal) => request(`/reports/${id(reportId)}/results/preview`, {
    method: 'POST', body, signal, readOnly: true,
  }),
  applyApprovedFormulas: (reportId, body) => request(`/reports/${id(reportId)}/results/apply-approved-formulas`, { method: 'POST', body }),
  getFormulaPreviews: (reportId) => request(`/reports/${id(reportId)}/results/formula-previews`),
  saveCalculationInputs: (reportId, body) => request(`/reports/${id(reportId)}/results/calculation-inputs`, { method: 'PATCH', body }),
  getDocumentDownload: (documentId) => request(`/documents/${id(documentId)}/download`),

  // Billing, laboratory, dashboard and health
  getBusiness: (params) => request('/billing/business', { params }),
  getInvoices: (params) => request('/invoices', { params }),
  createInvoice: (body) => request('/invoices', { method: 'POST', body }),
  recordPayment: (invoiceId, body) => request(`/invoices/${id(invoiceId)}/payments`, { method: 'POST', body }),
  getBillingSummary: (params) => request('/billing/summary', { params }),
  getDashboardStats: () => request('/dashboard/stats'),
  getReportNotifications: () => request('/dashboard/report-notifications'),
  getReportDesign: (testId) => request('/report-design', { params: testId ? { testId } : undefined }),
  getInterpretationDesignSummary: () => request('/report-design/interpretations/summary'),
  getApprovedInterpretationTemplates: (testIds = []) =>
    request('/report-design/approved-templates', {
      params: { testIds: (testIds || []).filter(Boolean).join(',') },
    }),
  previewReportDesign: (body) => request('/report-design/preview', { method: 'POST', body, readOnly: true }),
  saveReportDesign: (body) => request('/report-design/draft', { method: 'PUT', body }),
  discardReportDesign: (body) => request('/report-design/draft', { method: 'DELETE', body }),
  approveReportDesign: (body) => request('/report-design/approve', { method: 'POST', body }),
  restoreReportDesign: (body) => request('/report-design/restore', { method: 'POST', body }),
  getReportBranding: () => request('/laboratory/branding'),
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
  previewFormulaImport: (entries) => request('/formulas/import/preview', { method: 'POST', body: { entries } }),
  importFormulaDrafts: (entries) => request('/formulas/import/drafts', { method: 'POST', body: { entries } }),
  getFormulaUsages: (formulaId) => request(`/formulas/${id(formulaId)}/usages`),
  getFormulaActivationImpact: (formulaId, version) => request(`/formulas/${id(formulaId)}/activation-impact/${id(version)}`),
  getFormulaVersions: (formulaId) => request(`/formulas/${id(formulaId)}/versions`),
  getFormulaAudit: (formulaId) => request(`/formulas/${id(formulaId)}/audit`),
  duplicateFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}/duplicate`, { method: 'POST', body }),
  archiveFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}/archive`, { method: 'POST', body }),
  bulkFormulaAssignments: (entries, preview) => request('/formulas/assignments/bulk', { method: 'POST', body: { entries, preview } }),
  approveBulkFormulaAssignments: (entries) => request('/formulas/assignments/approve-bulk', { method: 'POST', body: { entries } }),
  deleteFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}`, { method: 'DELETE', body }),
  updateFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}`, { method: 'PATCH', body }),
  validateFormulaVersion: (formulaId, body) => request(`/formulas/${id(formulaId)}/validate`, { method: 'POST', body }),
  previewFormulaVersion: (formulaId, body) => request(`/formulas/${id(formulaId)}/preview`, { method: 'POST', body }),
  approveFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}/approve`, { method: 'POST', body }),
  approveFormulaVersions: (entries) => request('/formulas/approve-bulk', { method: 'POST', body: { entries } }),
  activateFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}/activate`, { method: 'POST', body }),
  deactivateFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}/deactivate`, { method: 'POST', body }),
  restoreFormula: (formulaId, body) => request(`/formulas/${id(formulaId)}/restore`, { method: 'POST', body }),

  // Parameter configuration (result controls, options and formula bindings)
  getAbnormalSettings: () => request('/abnormal-result-settings'),
  saveAbnormalSettings: (body) => request('/abnormal-result-settings', { method: 'PUT', body }),
  restoreAbnormalSettings: (body) => request('/abnormal-result-settings/restore', { method: 'POST', body }),
  previewAbnormalSettings: (body) => request('/abnormal-result-settings/preview', { method: 'POST', body, readOnly: true }),
  getReferenceRanges: (testId, paramId) => request(parameterPath(testId, paramId, '/reference-ranges')),
  saveReferenceRanges: (testId, paramId, body) => request(parameterPath(testId, paramId, '/reference-ranges'), { method: 'PUT', body }),
  previewReferenceRanges: (testId, paramId, body) => request(parameterPath(testId, paramId, '/reference-ranges/preview'), { method: 'POST', body, readOnly: true }),
  approveReferenceRanges: (testId, paramId, body) => request(parameterPath(testId, paramId, '/reference-ranges/approve'), { method: 'POST', body }),
  getParameterResultConfig: (testId, paramId) => request(parameterPath(testId, paramId, '/result-config')),
  getFormulaSuggestions: (testId, paramId) => request(parameterPath(testId, paramId, '/formula-suggestions')),
  getDependencyCandidates: (testId, paramId, params) => request(parameterPath(testId, paramId, '/dependency-candidates'), { params }),
  validateParameterFormula: (testId, paramId, formula) => request(parameterPath(testId, paramId, '/validate-formula'), { method: 'POST', body: { formula } }),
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
