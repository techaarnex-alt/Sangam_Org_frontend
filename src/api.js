// Local (offline) data layer for New Sangam Diagnostic Centre.
//
// The screens call this module exactly the way the original React app calls its backend
// API. Here every call is answered from the browser: the catalogue and sign-in
// are handled by services/, while patients, reports, billing and doctors are
// kept by AppContext in browser storage (a `null` answer means "no server
// record - keep the local one").
import { catalogueStore } from './services/catalogueStore';
import { localAuth } from './services/localAuth';

const none = async () => null;
const settle = (fn) => async (...args) => fn(...args);

export const SESSION_KEY = 'sangam-session';

export const api = {
  // ---- Authentication -------------------------------------------------
  login: settle((identifier, password) => {
    const result = localAuth.login(identifier, password);
    try {
      localStorage.setItem(SESSION_KEY, 'active');
      sessionStorage.setItem(SESSION_KEY, 'active');
    } catch {}
    return result;
  }),
  getMe: settle(() => localAuth.currentUser()),
  updateProfile: settle((payload = {}) => {
    const user = localAuth.updateProfile({
      name: payload.name || payload.fullName,
      email: payload.email,
      laboratory: {
        ...(payload.phones ? { phones: payload.phones } : {}),
        ...(payload.address ? { address: payload.address } : {}),
        ...(payload.authorisedSignatory
          ? { authorisedSignatory: payload.authorisedSignatory }
          : {}),
      },
    });
    return user;
  }),
  logout: settle(() => {
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    } catch {}
  }),
  forgetPassword: settle(() => {
    throw new Error(
      'Password reset by e-mail is not available offline. Sign in and use System Settings to change the password.'
    );
  }),
  resetPassword: settle((payload = {}) =>
    localAuth.changePassword({
      currentPassword: payload.oldPassword,
      newPassword: payload.newPassword,
    })
  ),

  // ---- Records kept locally by AppContext -------------------------------
  getPatients: none,
  createPatient: none,
  getPatient: none,
  updatePatient: none,
  getDoctors: none,
  createDoctor: none,
  updateDoctor: none,
  getDoctorEarnings: none,
  getReports: none,
  getReport: none,
  createReport: none,
  updateReport: none,
  saveResults: none,
  finalizeReport: none,
  reopenReport: none,
  reorderReportItems: none,
  getInvoices: none,
  recordPayment: none,
  getBillingSummary: none,
  getDashboardStats: none,
  getLaboratory: settle(() => localAuth.currentUser().laboratory),
  updateLaboratory: settle((payload) => localAuth.updateProfile({ laboratory: payload }).laboratory),

  // ---- Flat tests and booking groups ------------------------------------
  getTests: settle(() => catalogueStore.flatTests()),
  createTest: settle(() => null),
  updateTest: settle(() => null),
  deleteTest: settle(() => null),
  getTestGroups: settle(() => catalogueStore.groups()),

  // ---- Nested Test Catalogue ----------------------------------------------
  getCatalogueCategories: settle(() => catalogueStore.categories()),
  getCatalogueTests: settle((category, params) => catalogueStore.list(category, params)),
  getCatalogueTest: settle((id) => catalogueStore.get(id)),
  createCatalogueTest: settle((category, payload) => catalogueStore.create(category, payload)),
  updateCatalogueTest: settle((id, payload) => catalogueStore.update(id, payload)),
  deleteCatalogueTest: settle((id) => catalogueStore.remove(id)),
  reorderCatalogueCategories: settle((names) => catalogueStore.reorderCategories(names)),
  reorderCategoryTests: settle((category, ids) => catalogueStore.reorderTests(category, ids)),
  reorderTestParameters: settle((id, ids) => catalogueStore.reorderParameters(id, ids)),
  addCatalogueParameter: settle((id, payload) => catalogueStore.addParameter(id, payload)),
  updateCatalogueParameter: settle((id, paramId, payload) =>
    catalogueStore.updateParameter(id, paramId, payload)
  ),
  removeCatalogueParameter: settle((id, paramId) => catalogueStore.removeParameter(id, paramId)),
};
