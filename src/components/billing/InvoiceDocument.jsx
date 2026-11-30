import React from 'react';
import { patientName } from '../../utils/helpers';
import './InvoiceDocument.css';

const money = (value) => `₹${Number(value || 0).toFixed(2)}`;

export default function InvoiceDocument({ report, patient, labProfile = {} }) {
  if (!report) return null;

  const rawTests = report.tests || [];

  // Authoritative line items: booked services, else invoice snapshot, else report tests.
  const lineItems =
    Array.isArray(report.bookedServices) && report.bookedServices.length > 0
      ? report.bookedServices.map((s) => ({
          name: s.name,
          rate: Number(s.rateSnapshot != null ? s.rateSnapshot : s.rate || 0),
        }))
      : Array.isArray(report.invoice?.itemSnapshots) &&
        report.invoice.itemSnapshots.length > 0
      ? report.invoice.itemSnapshots.map((s) => ({
          name: s.testName,
          rate: Number(s.rate || 0),
        }))
      : rawTests.map((t) => ({
          name: t.name,
          rate: Number(
            t.rate != null ? t.rate : t.rateSnapshot != null ? t.rateSnapshot : 0
          ),
        }));

  // Keep the bill in the same order as the booking / report.
  const position = new Map(
    rawTests.map((t, i) => [String(t.name || '').toLowerCase(), i])
  );
  if (position.size) {
    lineItems.sort(
      (a, b) =>
        (position.get(String(a.name || '').toLowerCase()) ?? 9999) -
        (position.get(String(b.name || '').toLowerCase()) ?? 9999)
    );
  }

  const computedSubtotal = lineItems.reduce(
    (sum, item) => sum + Number(item.rate || 0),
    0
  );
  const fee = computedSubtotal > 0 ? computedSubtotal : Number(report.fee || 0);
  const discount = Number(report.discount || 0);
  const paid = Number(report.paid || 0);
  const netFee = Math.max(0, fee - discount);
  const due = Math.max(0, netFee - paid);
  const invoiceNo = `SD/INV/${String(report.number || '')
    .replace(/\D/g, '')
    .padStart(4, '0')}`;

  const labPhones =
    labProfile.phones && labProfile.phones.length
      ? labProfile.phones[0]
      : '0522-3189685';
  const labEmail = labProfile.email || 'newsangam072@gmail.com';
  const labAddress =
    labProfile.address ||
    'TCV Shop No. 63, Opp. RML Hospital, Vibhuti Khand, Gomti Nagar, Lucknow - 226010';
  const labName = (labProfile.name || 'New Sangam Diagnostic Centre').toUpperCase();
  const base = import.meta.env.BASE_URL;

  return (
    <div id="rkInvoiceArea" className="invoice-stack">
      <article className="rk-invoice">
        <header className="rk-invoice-head">
          <img src={`${base}sangam-logo.jpg`} alt="New Sangam Diagnostic Centre" />
          <div>
            <h1>{labName}</h1>
            <p>{labAddress}</p>
            <p>
              ☎ {labPhones} &nbsp; | &nbsp; {labEmail}
            </p>
          </div>
          <div className="rk-invoice-title">
            <b>TAX INVOICE</b>
            <span>Invoice no. {invoiceNo}</span>
            <span>Date: {report.createdOn}</span>
          </div>
        </header>

        <section className="rk-invoice-info">
          <div>
            <p>
              <strong>Patient name</strong>: {patientName(patient) || '—'}
            </p>
            <p>
              <strong>Patient ID</strong>: {patient?.id || report.patientId}
            </p>
            <p>
              <strong>Age / Gender</strong>: {patient?.age || '—'}{' '}
              {patient?.ageUnit || 'years'} / {patient?.gender || '—'}
            </p>
          </div>
          <div>
            <p>
              <strong>Report no.</strong>: {report.number}
            </p>
            <p>
              <strong>Referred by</strong>: {patient?.reference || 'Self'}
            </p>
            <p>
              <strong>Payment status</strong>:{' '}
              <span className={`rk-invoice-status ${due ? 'due' : 'paid'}`}>
                {due ? 'PART PAYMENT / DUE' : 'PAID IN FULL'}
              </span>
            </p>
          </div>
        </section>

        <table className="rk-invoice-table">
          <thead>
            <tr>
              <th>S.No.</th>
              <th>Laboratory service / investigation</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {lineItems.map((item, index) => (
              <tr key={`${item.name}-${index}`}>
                <td>{index + 1}</td>
                <td>
                  <b>{item.name}</b>
                  <br />
                  <span style={{ fontSize: 9, color: '#627372' }}>
                    Laboratory investigation
                  </span>
                </td>
                <td>{money(item.rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <section className="rk-invoice-summary">
          <p>
            <span>Total</span>
            <b>{money(fee)}</b>
          </p>
          <p>
            <span>Discount</span>
            <b>{money(discount)}</b>
          </p>
          <p className="grand">
            <span>Net total</span>
            <span>{money(netFee)}</span>
          </p>
          <p>
            <span>Received · {report.paymentMethod || 'Cash'}</span>
            <b>{money(paid)}</b>
          </p>
          <p>
            <span>Balance due</span>
            <b>{money(due)}</b>
          </p>
        </section>

        <footer className="rk-invoice-foot">
          <div>
            <b>Thank you for choosing New Sangam Diagnostic Centre.</b>
            <br />
            This is a computer-generated invoice and does not require a
            physical stamp.
            <br />
            Services once rendered are subject to laboratory terms and
            conditions.
          </div>
          <div>
            <b>Authorised Signatory</b>
          </div>
        </footer>
      </article>
    </div>
  );
}
