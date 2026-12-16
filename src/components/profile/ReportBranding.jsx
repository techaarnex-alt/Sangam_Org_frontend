import React, { useEffect, useState } from "react";
import { api } from "../../api";

const assets = [
  ["logoAssetUrl", "Separate logo", "/sangam-logo.jpg"],
  ["watermarkAssetUrl", "Separate watermark", ""],
  [
    "signatureAssetUrl",
    "Pathologist signature",
    "/doctor-signature-transparent.png",
  ],
];

export default function ReportBranding() {
  const [record, setRecord] = useState(null);
  const [changes, setChanges] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    api
      .getReportBranding()
      .then((data) => {
        if (active) setRecord(data);
      })
      .catch((error) => {
        if (active) setMessage(error.message);
      });
    return () => {
      active = false;
    };
  }, []);

  function upload(field, file) {
    if (!file) return;
    if (
      !["image/png", "image/jpeg"].includes(file.type) ||
      file.size > 450000
    ) {
      setMessage("Select a PNG or JPEG up to 450 KB.");
      return;
    }
    setMessage("");
    const reader = new FileReader();
    reader.onload = () =>
      setChanges((current) => ({ ...current, [field]: reader.result }));
    reader.onerror = () => setMessage("Could not read this image.");
    reader.readAsDataURL(file);
  }

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const updated = await api.updateLaboratory(changes);
      setRecord(updated);
      setChanges({});
      setMessage("Report branding saved.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="profile-report-branding">
      <h2>Report branding</h2>
      {message && <p role="status">{message}</p>}
      {record && (
        <>
          <div className="profile-branding-grid">
            <div>
              <h3>Letterhead</h3>
              <img src={`${import.meta.env.BASE_URL}report.jpeg`} alt="Letterhead" />
            </div>
            {assets.map(([field, label, fallback]) => {
              const image = changes[field] ?? record[field] ?? fallback;
              return (
                <div key={field}>
                  <h3>{label}</h3>

                  {image && <img src={image} alt={label} />}
                  <input
                    type="file"
                    aria-label={"Replace " + label}
                    accept="image/png,image/jpeg"
                    disabled={busy}
                    onChange={(event) => {
                      upload(field, event.target.files[0]);
                      event.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy || image === fallback}
                    onClick={() =>
                      setChanges((current) => ({
                        ...current,
                        [field]: fallback,
                      }))
                    }
                  >
                    Restore default
                  </button>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            disabled={busy || Object.keys(changes).length === 0}
            onClick={save}
          >
            Save branding
          </button>
        </>
      )}
    </section>
  );
}
