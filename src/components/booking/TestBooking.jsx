import React, { useRef, useState } from 'react';
import { Oval } from 'react-loader-spinner';
import { useApp } from '../../context/AppContext';
import { SAMPLE_TYPES } from '../../constants';
import { date, patientName } from '../../utils/helpers';
import CategoryInvestigationPicker from './CategoryInvestigationPicker';
import './TestBooking.css';

export default function TestBooking() {
  const {
    data,
    newReportPatientId,
    newReportDoctorId,
    setNewReportDoctorId,
    createReport,
    catalogue,
    testGroups,
    bookingTests,
    bookingPickerKey,
    setBookingFee,
    setView,
  } = useApp();
  const [creatingDraft, setCreatingDraft] = useState(false);
  const draftInProgress = useRef(false);

  async function submitDraft(event) {
    event.preventDefault();
    if (draftInProgress.current) return;
    draftInProgress.current = true;
    setCreatingDraft(true);
    try {
      await createReport(event);
    } finally {
      draftInProgress.current = false;
      setCreatingDraft(false);
    }
  }

  const selectedBookingPatient =
    data.patients.find((p) => p.id === newReportPatientId) ||
    (data.patients.length ? data.patients[0] : null);

  return (
    <div className="page-container test-booking-container">
      <header className="page-head">
        <div>
          <span className="eyebrow">TEST BOOKING</span>
        </div>
      </header>
      <form className="panel patient-form" onSubmit={submitDraft} aria-busy={creatingDraft}>
        <fieldset disabled={creatingDraft}>
          <legend>Patient and billing</legend>
          <div className="form-grid">
            <label className="wide">
              <span>Patient</span>
              <input
                type="hidden"
                name="patientId"
                value={selectedBookingPatient?.id || ''}
                required
              />
              <div className="test-booking-selected-patient-box">
                <div className="test-booking-patient-main">
                  <span className="test-booking-patient-name">
                    👤{' '}
                    <b>
                      {selectedBookingPatient
                        ? `${selectedBookingPatient.id} · ${patientName(
                          selectedBookingPatient
                        )}`
                        : 'No patient selected'}
                    </b>
                  </span>
                  <button
                    type="button"
                    className="secondary small"
                    onClick={() => setView('patients')}
                    title="Select a different patient from Registered Patients"
                  >
                    ⇄ Change patient from list
                  </button>
                </div>
                {selectedBookingPatient && (
                  <div
                    className="billing-patient-meta"
                    style={{ marginTop: '8px' }}
                  >
                    <span>
                      Patient ID: <b>{selectedBookingPatient.id}</b>
                    </span>
                    <span>
                      Name: <b>{patientName(selectedBookingPatient)}</b>
                    </span>
                    <span>
                      Age / Gender:{' '}
                      <b>
                        {selectedBookingPatient.age}{' '}
                        {selectedBookingPatient.ageUnit || 'Years'} /{' '}
                        {selectedBookingPatient.gender}
                      </b>
                    </span>
                    <span>
                      Mobile: <b>{selectedBookingPatient.mobile || '—'}</b>
                    </span>
                    <span>
                      Referred by:{' '}
                      <b>{selectedBookingPatient.reference || 'Self'}</b>
                    </span>
                  </div>
                )}
              </div>
            </label>
            <label>
              Referred by
              <select
                name="doctorId"
                value={
                  newReportDoctorId || selectedBookingPatient?.doctorId || ''
                }
                onChange={(event) => setNewReportDoctorId(event.target.value)}
              >
                <option value="">Self / direct walk-in</option>
                {data.doctors.map((doctor) => (
                  <option value={doctor.id} key={doctor.id}>
                    {doctor.doctorCode} · {doctor.name} (
                    {doctor.referralPercentage}%)
                  </option>
                ))}
              </select>
            </label>
            <label>
              Sample type
              <select
                name="sampleType"
                defaultValue={selectedBookingPatient?.sampleType || 'Blood'}
                key={selectedBookingPatient?.id}
              >
                {SAMPLE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Collected on
              <input
                name="collectedOn"
                defaultValue={date()}
                placeholder="DD/MM/YYYY"
              />
            </label>
          </div>
        </fieldset>
        <fieldset className="visit-tests" disabled={creatingDraft}>
          <legend>Select tests for this visit</legend>
          <p className="field-help">
            Choose a panel or category from the groups below to open investigations with rates. A draft report and billing entry will be created from these selections.
          </p>
          <CategoryInvestigationPicker
            key={bookingPickerKey || `booking-picker-${selectedBookingPatient?.id || 'none'}`}
            catalogue={catalogue}
            testGroups={testGroups.map((group) => group.rawGroup)}
            bookingTests={bookingTests}
            onSelectionChange={(total) => setBookingFee && setBookingFee(total)}
          />
        </fieldset>
        <div className="test-booking-submit">
          <button type="submit" disabled={creatingDraft}>Create draft report</button>
          {creatingDraft && (
            <div className="test-booking-loading" role="status">
              <div aria-hidden="true">
                <Oval width={24} height={24} color="#d9002b" secondaryColor="#f5c4ce" />
              </div>
              <span>Creating draft report…</span>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
