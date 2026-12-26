import React, { useLayoutEffect, useRef, useState } from "react";
import { resolveApprovedLayout, defaultReportLayout } from "../../utils/reportLayout";
import ReportDocument from "../reports/ReportDocument";

const ticks = (length) => Array.from({ length: Math.floor(length / 2) + 1 }, (_, index) => index * 2);
const rulerX = ticks(210);
const rulerY = ticks(297);
const mm = (value) => `${Number(value.toFixed(2))} mm`;

function Ruler({ vertical = false, labelEvery }) {
  return (
    <div className={`printer-ruler ${vertical ? "printer-ruler-y" : "printer-ruler-x"}`} aria-hidden="true">
      {(vertical ? rulerY : rulerX).map((tick) => (
        <span key={tick} className={tick % 10 === 0 ? "major" : undefined}
          style={vertical ? { top: `${tick}mm` } : { left: `${tick}mm` }}>
          {tick % labelEvery === 0 ? tick : null}
        </span>
      ))}
    </div>
  );
}

export default function PrinterStudioPreview({ report, patient, mode, approvedDesign, disabled, onGuide, adjustment }) {
  const viewport = useRef(null);
  const paper = useRef(null);
  const drag = useRef(null);
  const [page, setPage] = useState(0);
  const [measurement, setMeasurement] = useState({ count: 1, offset: 0 });
  const [fit, setFit] = useState(0.5);
  const [zoom, setZoom] = useState(1);
  const [rulers, setRulers] = useState(true);
  const [guides, setGuides] = useState(true);
  const [compare, setCompare] = useState(false);
  const [approvedOnly, setApprovedOnly] = useState(false);
  const [sampleChoice, setSampleChoice] = useState(null);
  const longSample = sampleChoice === null ? adjustment?.key === "rows" : sampleChoice === "long";
  const withoutLetterhead = mode === "without";
  const current = resolveApprovedLayout(report.reportDesignSnapshot, withoutLetterhead) ?? defaultReportLayout;
  const approved = resolveApprovedLayout(approvedDesign, withoutLetterhead) ?? defaultReportLayout;
  const layout = approvedOnly ? approved : current;
  const scale = fit * zoom;
  const currentPage = Math.min(page, measurement.count - 1);

  useLayoutEffect(() => {
    if (sampleChoice === null && adjustment?.key === "rows") setSampleChoice("long");
  }, [sampleChoice, adjustment?.key]);

  useLayoutEffect(() => {
    const node = viewport.current;
    const update = () => {
      const styles = window.getComputedStyle(node);
      const horizontalPadding = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
      const verticalPadding = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
      const heightLimit = parseFloat(styles.maxHeight);
      const availableWidth = node.clientWidth - horizontalPadding - 2;
      const availableHeight = Number.isFinite(heightLimit) ? heightLimit - verticalPadding - 2 : Infinity;
      setFit(Math.max(0.1, Math.min(1, availableWidth / (210 * 96 / 25.4), availableHeight / (297 * 96 / 25.4))));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  useLayoutEffect(() => {
    const pages = paper.current.querySelectorAll(".rk-report-paper");
    const count = Math.max(1, pages.length);
    const selected = pages[Math.min(page, count - 1)];
    if (!selected) return;
    const offset = (selected.getBoundingClientRect().top - pages[0].getBoundingClientRect().top) / scale;
    setMeasurement((previous) => previous.count === count && Math.abs(previous.offset - offset) < 0.1
      ? previous : { count, offset });
  }, [report, mode, page, longSample, approvedOnly, scale, approvedDesign]);

  function startGuide(event, key) {
    if (disabled || approvedOnly || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { key, origin: key === "top" ? event.clientY : event.clientX, initial: layout[key], scale };
  }

  function moveGuide(event) {
    if (!drag.current) return;
    const { key, origin, initial, scale: initialScale } = drag.current;
    const point = key === "top" ? event.clientY : event.clientX;
    onGuide(key, initial + (point - origin) * 25.4 / (96 * initialScale));
  }

  const guideLines = (values, original = false) => {
    const top = values.top + values.y;
    const left = values.side + values.x;
    const right = values.side - values.x;
    return (
      <div className={`printer-guides ${original ? "is-approved" : ""}`} aria-hidden="true">
        <div className="printer-guide-top" style={{ top: `${top}mm` }} />
        <div className="printer-guide-left" style={{ left: `${left}mm` }} />
        <div className="printer-guide-right" style={{ right: `${right}mm` }} />
        {!original && <>
          <span className="printer-measure-top" style={{ height: `${top}mm` }}>↕ {mm(top)}</span>
          <span className="printer-measure-side" style={{ left: `${left}mm`, top: `${top}mm` }}>↔ {mm(left)} / {mm(right)}</span>
        </>}
      </div>
    );
  };

  return (
    <section className="printer-preview" aria-label="A4 report preview">
      <div className="printer-preview-head">
        <div><h3>Live A4 preview</h3><small>210 × 297 mm · {withoutLetterhead ? "Without letterhead" : "With letterhead"}</small></div>
        <label>Sample
          <select value={longSample ? "long" : "short"} onChange={(event) => { setSampleChoice(event.target.value); setPage(0); }}>
            <option value="short">Short report</option><option value="long">Long report</option>
          </select>
        </label>
      </div>
      {adjustment && !approvedOnly && (
        <div className="printer-preview-adjustment">
          <span>Preview updated</span>
          <strong>{adjustment.label} · {adjustment.value} {adjustment.unit}</strong>
        </div>
      )}
      <div className="printer-preview-tools">
        <button type="button" className="secondary small" aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}>−</button>
        <button type="button" className="secondary small" onClick={() => setZoom(1)}>Fit page</button>
        <button type="button" className="secondary small" aria-label="Zoom in" disabled={zoom >= 2.5} onClick={() => setZoom(Math.min(2.5, zoom + 0.25))}>+</button>
        <label><input type="checkbox" checked={rulers} onChange={(event) => setRulers(event.target.checked)} /> Rulers</label>
        <label><input type="checkbox" checked={guides} onChange={(event) => setGuides(event.target.checked)} /> Guides</label>
        <label><input type="checkbox" checked={compare} disabled={!guides || approvedOnly} onChange={(event) => setCompare(event.target.checked)} /> Approved overlay</label>
        <label><input type="checkbox" checked={approvedOnly} onChange={(event) => { setApprovedOnly(event.target.checked); setPage(0); }} /> View approved</label>
      </div>
      <div className="printer-viewport" ref={viewport}>
        <div className="printer-preview-size" style={{ width: `calc(210mm * ${scale})`, height: `calc(297mm * ${scale})` }}>
          <div className="printer-preview-scale" style={{ transform: `scale(${scale})`, "--printer-ruler-font": `${9 / scale}px` }}>
            <div className="printer-paper-clip">
              <div ref={paper} style={{ transform: `translateY(-${measurement.offset}px)` }}>
                <ReportDocument
                  report={{ ...report,
                    tests: longSample ? report.tests : report.tests.slice(0, 3),
                    reportDesignSnapshot: approvedOnly ? approvedDesign : report.reportDesignSnapshot }}
                  patient={patient}
                  withoutLetterhead={withoutLetterhead}
                  useLatestLayout
                />
              </div>
            </div>
            {rulers && <>
              <Ruler labelEvery={scale < 0.55 ? 20 : 10} />
              <Ruler vertical labelEvery={scale < 0.55 ? 20 : 10} />
            </>}
            {guides && <>
              {compare && !approvedOnly && guideLines(approved, true)}
              {guideLines(layout)}
              {!disabled && !approvedOnly && ["top", "side"].map((key) => (
                <button key={key} type="button" tabIndex={-1} aria-label={key === "top" ? "Drag top margin" : "Drag side margins"}
                  className={`secondary printer-guide-handle printer-guide-handle-${key}`}
                  style={key === "top" ? { top: `${layout.top + layout.y}mm` } : { left: `${layout.side + layout.x}mm` }}
                  onPointerDown={(event) => startGuide(event, key)} onPointerMove={moveGuide}
                  onLostPointerCapture={() => { drag.current = null; }} />
              ))}
            </>}
          </div>
        </div>
      </div>
      <div className="printer-preview-pages">
        <button type="button" className="secondary small" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
        <span role="status">Page {currentPage + 1} of {measurement.count}</span>
        <button type="button" className="secondary small" disabled={currentPage >= measurement.count - 1} onClick={() => setPage(currentPage + 1)}>Next</button>
      </div>
      {guides && compare && !approvedOnly && (
        <div className="printer-guide-legend">
          <span><i className="printer-guide-swatch is-approved" aria-hidden="true" /> Approved position</span>
          <span><i className="printer-guide-swatch" aria-hidden="true" /> Current position</span>
        </div>
      )}
    </section>
  );
}
