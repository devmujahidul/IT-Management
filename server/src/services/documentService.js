import PDFDocument from "pdfkit";
import path from "node:path";
import Branding from "../models/Branding.js";

export async function getBranding() {
  return Branding.findOneAndUpdate(
    { key: "default" },
    {},
    { upsert: true, new: true, setDefaultsOnInsert: true }
  ).lean();
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[character]));
}

const ignoredSpeccySections = new Set([
  "Summary",
  "Services",
  "Environment Variables",
  "Power Profile",
  "Uptime",
  "Windows Update",
  "Windows Defender",
  "Antivirus",
  ".NET Frameworks installed",
  "Internet Explorer",
  "PowerShell",
  "S.M.A.R.T",
  "S.M.A.R.T attributes",
  "Voltage",
  "PCI Data",
  "Driver",
  "Count of performance levels : 1",
  "Count of performance levels : 3",
  "Process List",
  "System Folders",
  "Network Shares",
  "Current TCP Connections"
]);

function isIgnoredSpeccySection(title = "") {
  const normalizedTitle = title.replace(/^#+\s*/, "");
  return ignoredSpeccySections.has(normalizedTitle)
    || normalizedTitle === "Users"
    || /^C:\\/.test(normalizedTitle)
    || /^Process List/i.test(normalizedTitle)
    || /^Current TCP Connections/i.test(normalizedTitle)
    || /^Network Shares/i.test(normalizedTitle);
}

function collectSectionRows(section, rows = [], prefix = "") {
  if (isIgnoredSpeccySection(section.title)) return rows;
  const group = prefix ? `${prefix} / ${section.title}` : "";
  if (group && ((section.entries || []).length || (section.sections || []).length)) {
    rows.push({ label: group, value: "", group: true });
  }
  for (const entry of section.entries || []) {
    if (entry.title || entry.value) {
      rows.push({
        label: `${group ? `${group} / ` : ""}${entry.title || "Details"}`,
        value: entry.value || ""
      });
    }
    for (const child of entry.children || []) collectSectionRows(child, rows, group);
  }
  for (const child of section.sections || []) collectSectionRows(child, rows, group);
  return rows;
}

function renderSpeccySection(section) {
  if (isIgnoredSpeccySection(section.title)) return "";
  const rows = collectSectionRows(section);
  if (!rows.length) return "";
  return `<section class="speccy-section"><h3>${escapeHtml(section.title)}</h3><table><tbody>${rows.map((row) => `<tr class="${row.group ? "group-row" : ""}"><th>${escapeHtml(row.label)}</th><td>${escapeHtml(row.value)}</td></tr>`).join("")}</tbody></table></section>`;
}

export function renderSpeccySections(sections = []) {
  return `<div class="spec-grid">${sections.map(renderSpeccySection).join("")}</div>`;
}

function serviceValue(value, fallback = "") {
  return escapeHtml(value || fallback);
}

function serviceDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-GB");
}

function renderServiceAssessmentRows(record, expanded = false, minRows = 10) {
  const assessments = record?.assessmentRows || [];
  let rows = [];
  if (assessments.length) {
    rows = assessments.map((item) => `<tr><td>${serviceDate(item.date)}</td><td>${serviceValue(item.request)}</td><td>${serviceValue(item.diagnosis)}</td><td>${serviceValue(item.status, "Open")}</td><td>${serviceDate(item.completedDate)}</td></tr>`);
  } else if (record) {
    rows = [`<tr><td>${serviceDate(record.openedAt)}</td><td>${serviceValue(record.issue)}</td><td>${serviceValue(record.diagnosis, "Not recorded")}</td><td>${serviceValue(record.status, "Open")}</td><td>${serviceDate(record.completedAt)}</td></tr>`];
  }
  const rowCount = Math.max(expanded ? 24 : minRows, rows.length);
  while (rows.length < rowCount) rows.push("<tr><td></td><td></td><td></td><td></td><td></td></tr>");
  return rows.join("");
}

function renderServiceWorkRows(record, expanded = false) {
  const items = record?.items || [];
  const rowCount = Math.max(expanded ? 30 : 20, items.length);
  return Array.from({ length: rowCount }, (_, index) => {
    const item = items[index];
    return item
      ? `<tr><td class="item-number">${index + 1}</td><td>${serviceValue(item.description)}</td><td>${serviceValue(item.action)}</td><td>${serviceValue(item.serialNumber, "—")}</td><td>${item.employeeSignature ? "Digitally signed" : ""}</td><td>${item.technicianSignature ? "Digitally signed" : ""}</td></tr>`
      : `<tr><td class="item-number">${index + 1}</td><td></td><td></td><td></td><td></td><td></td></tr>`;
  }).join("");
}

export function combineServiceRecords(records = []) {
  if (!records.length) return null;
  if (records.length === 1) return records[0];
  const sorted = [...records].sort((left, right) => new Date(left.openedAt) - new Date(right.openedAt));
  const assessments = sorted.flatMap((record) => record.assessmentRows?.length
    ? record.assessmentRows
    : [{ date: record.openedAt, request: record.issue, diagnosis: record.diagnosis, status: record.status, completedDate: record.completedAt }]);
  return {
    ...sorted[0],
    issue: sorted.map((record) => record.issue).filter(Boolean).join(" | "),
    diagnosis: sorted.map((record) => record.diagnosis).filter(Boolean).join(" | "),
    status: sorted[sorted.length - 1].status,
    completedAt: sorted[sorted.length - 1].completedAt,
    assessmentRows: assessments,
    items: sorted.flatMap((record) => record.items || [])
  };
}

export function renderDeviceServiceAcknowledgeBody(record = null) {
  const openedDate = record ? serviceDate(record.openedAt) : `<span class="write-line short"></span>`;
  const fieldValue = (value, fallback = "—") => record ? serviceValue(value, fallback) : `<span class="write-line"></span>`;
  const affectedEquipment = record?.affectedEquipment?.length
    ? record.affectedEquipment
    : record?.deviceName
      ? [{ name: record.deviceName, assetTag: record.assetTag, serialNumber: record.serialNumber }]
      : [];
  const affectedEquipmentRows = Array.from({ length: Math.max(15, affectedEquipment.length) }, (_, index) => {
    const item = affectedEquipment[index];
    return item
      ? `<tr><td>${serviceValue(item.name)}</td><td>${serviceValue(item.assetTag)}</td><td>${serviceValue(item.serialNumber)}</td></tr>`
      : "<tr><td></td><td></td><td></td></tr>";
  }).join("");
  const assessmentRows = renderServiceAssessmentRows(record, false, 12);
  const workRows = renderServiceWorkRows(record);
  const workRowCount = Math.max(20, record?.items?.length || 0);
  const workRowHeight = Math.min(39, 780 / workRowCount);

  return `<style media="print">.service-document-page-one{height:240mm;display:flex;flex-direction:column}.service-document-page-one .service-control,.service-document-page-one .service-heading{margin-bottom:6px}.service-document-page-one .service-section-title{padding-top:4px;padding-bottom:4px}.service-document-page-one .service-fields>div{min-height:38px;padding-top:4px;padding-bottom:4px}.service-document-page-one .affected-equipment-section,.service-document-page-one .service-assessment-section{display:flex;flex:1 1 0;flex-direction:column;min-height:0}.service-document-page-one .affected-equipment-section{flex:1.1 1 0}.service-document-page-one .affected-equipment-table,.service-document-page-one .service-assessment-section table{flex:1 1 0;height:auto;min-height:0}.service-document-page-one .service-assessment-section .service-assessment-table td{height:22px}.service-document-page-one .affected-equipment-table td{height:20px}.service-document-page-two .service-work-section{margin-bottom:4px}.service-document-page-two .service-record-table th,.service-document-page-two .service-record-table td{padding:2px 3px;font-size:7px;line-height:1.05}.service-document-page-two .service-record-table td{height:${workRowHeight}px}.service-document-page-two .service-note{padding:4px 6px;font-size:7px}.service-document-page-two .service-log-note{padding:4px 6px;font-size:7px}</style>
  <section class="service-document print-page service-document-page-one">
    <div class="service-control">
      <div><span>Document</span><strong>UNIVERSAL IT SERVICE</strong></div>
      <div><span>Form no.</span><strong>IT-SVC-02</strong></div>
      <div><span>Revision</span><strong>01</strong></div>
      <div><span>Page</span><strong>1 of 2</strong></div>
    </div>
    <div class="service-heading">
      <div><span class="service-kicker">Information Technology Department</span><h2>Universal IT Service Form</h2><p>For internet/network issues, attendance devices, equipment, and other IT problems</p></div>
      <div class="official-mark">IT<br><small>CONTROLLED<br>FORM</small></div>
    </div>
    <div class="service-section">
      <div class="service-section-title"><span>01</span> Site and service particulars</div>
      <div class="service-fields service-fields-three">
        <div><label>Service category</label><strong>${fieldValue(record?.deviceType)}</strong></div>
        <div><label>Site / location</label><strong>${fieldValue(record?.site || record?.location)}</strong></div>
        <div><label>Section / department</label><strong>${fieldValue(record?.section)}</strong></div>
        <div><label>Reported by / requester</label><strong>${fieldValue(record?.requesterName)}</strong></div>
        <div><label>Service date</label><strong>${openedDate}</strong></div>
      </div>
    </div>
    <div class="service-section affected-equipment-section">
      <div class="service-section-title">Affected equipment or services (list all that apply)</div>
      <table class="service-assessment-table affected-equipment-table"><thead><tr><th>Equipment / service</th><th>Asset tag</th><th>Serial number</th></tr></thead><tbody>${affectedEquipmentRows}</tbody></table>
    </div>
    <div class="service-section service-assessment-section">
      <div class="service-section-title"><span>02</span> Service request and assessment</div>
      <table class="service-assessment-table"><thead><tr><th>Date</th><th>Issue / request reported</th><th>Diagnosis / assessment</th><th>Status</th><th>Completion date</th></tr></thead><tbody>${assessmentRows}</tbody></table>
    </div>
  </section>
  <section class="service-document print-page service-document-page-two">
    <div class="service-page-banner"><strong>Universal IT Service Form</strong><span>Service history continuation &nbsp;|&nbsp; Page 2 of 2</span></div>
    <div class="service-section service-work-section">
      <div class="service-section-title"><span>03</span> Work, parts and equipment record</div>
      <table class="service-record-table"><thead><tr><th class="item-number">No.</th><th>Part / service description</th><th>Action</th><th>Serial / asset no.</th><th>Requester initials / signature</th><th>IT Officer (IT Engineering) initials / signature</th></tr></thead><tbody>${workRows}</tbody></table>
      <div class="service-note"><strong>Note:</strong> Record each repaired, replaced, serviced or inspected item separately. Serial numbers are required for replacement equipment.</div>
    </div>
    <div class="service-log-note"><strong>Long-term service log:</strong> Use one row for each visit, service action or replaced part.</div>
  </section>`;
}

export function renderServiceAcknowledgeBody(employee, record = null) {
  const issue = record ? serviceValue(record.issue) : `<span class="write-line"></span>`;
  const diagnosis = record ? serviceValue(record.diagnosis, "Not recorded") : `<span class="write-line"></span>`;
  const openedDate = record ? serviceDate(record.openedAt) : `<span class="write-line short"></span>`;
  const completedDate = record ? serviceDate(record.completedAt) : `<span class="write-line short"></span>`;
  const assessmentRows = record?.assessmentRows?.length ? renderServiceAssessmentRows(record) : record
    ? `<tr><td>${openedDate}</td><td>${issue}</td><td>${diagnosis}</td><td>${serviceValue(record.status, "Open")}</td><td>${completedDate}</td></tr>`
    : renderServiceAssessmentRows();
  const workRows = renderServiceWorkRows(record);

  return `<section class="service-document print-page">
    <div class="service-control">
      <div><span>Document</span><strong>IT SERVICE ACKNOWLEDGE</strong></div>
      <div><span>Form no.</span><strong>IT-SVC-01</strong></div>
      <div><span>Revision</span><strong>01</strong></div>
      <div><span>Page</span><strong>1 of 2</strong></div>
    </div>
    <div class="service-heading">
      <div><span class="service-kicker">Information Technology Department</span><h2>IT Service Acknowledge Form</h2><p>Record of equipment service, repair, replacement, inspection and handover</p></div>
      <div class="official-mark">IT<br><small>CONTROLLED<br>FORM</small></div>
    </div>
    <div class="service-section">
      <div class="service-section-title"><span>01</span> Requester and equipment particulars</div>
      <div class="service-fields service-fields-three">
        <div><label>Employee name</label><strong>${serviceValue(employee.employeeName)}</strong></div>
        <div><label>Designation</label><strong>${serviceValue(employee.designation, "—")}</strong></div>
        <div><label>Department</label><strong>${serviceValue(employee.department, "—")}</strong></div>
        <div><label>Asset tag</label><strong>${serviceValue(employee.assetTag, "Not assigned")}</strong></div>
        <div><label>Employee number</label><strong>${serviceValue(employee.employeeNumber, "Not assigned")}</strong></div>
        <div><label>PC / equipment identifier</label><strong>${serviceValue(employee.serialNumber || employee.summary?.["Serial Number"], "—")}</strong></div>
        <div><label>Service date</label><strong>${openedDate}</strong></div>
      </div>
    </div>
    <div class="service-section">
      <div class="service-section-title">Equipment profile at intake</div>
      <div class="service-fields service-fields-three service-profile-fields">
        <div><label>Operating system</label><strong>${serviceValue(employee.summary?.["Operating System"], "—")}</strong></div>
        <div><label>Processor</label><strong>${serviceValue(employee.summary?.CPU, "—")}</strong></div>
        <div><label>Memory</label><strong>${serviceValue(employee.summary?.RAM, "—")}</strong></div>
        <div><label>Storage</label><strong>${serviceValue(employee.summary?.Storage, "—")}</strong></div>
        <div><label>Graphics</label><strong>${serviceValue(employee.summary?.Graphics, "—")}</strong></div>
        <div><label>Motherboard</label><strong>${serviceValue(employee.summary?.Motherboard, "—")}</strong></div>
      </div>
    </div>
    <div class="service-section">
      <div class="service-section-title"><span>02</span> Service request and assessment</div>
      <table class="service-assessment-table"><thead><tr><th>Date</th><th>Issue / request reported</th><th>Diagnosis / assessment</th><th>Status</th><th>Completion date</th></tr></thead><tbody>${assessmentRows}</tbody></table>
    </div>
  </section>
  <section class="service-document print-page service-document-page-two">
    <div class="service-page-banner"><strong>IT Service Acknowledge Form</strong><span>Service history continuation &nbsp;|&nbsp; Page 2 of 2</span></div>
    <div class="service-section service-work-section">
      <div class="service-section-title"><span>03</span> Work, parts and equipment record</div>
      <table class="service-record-table"><thead><tr><th class="item-number">No.</th><th>Part / service description</th><th>Action</th><th>Serial / asset no.</th><th>Employee initials / signature</th><th>IT Officer (IT Engineering) initials / signature</th></tr></thead><tbody>${workRows}</tbody></table>
      <div class="service-note"><strong>Note:</strong> Record each repaired, replaced, serviced or inspected item separately. Serial numbers are required for replacement equipment.</div>
    </div>
    <div class="service-log-note"><strong>Long-term service log:</strong> Use one row for each visit, service action or replaced part. Continue entries on the reverse side or attach an additional sheet when this page is full.</div>
  </section>`;
}

export function renderServiceTablesOnly(record = null) {
  return `<style media="print">.blank-service-tables{display:block;color:#1f2933;-webkit-print-color-adjust:exact;print-color-adjust:exact}.blank-service-tables .service-section{height:270mm;min-height:270mm;max-height:270mm;margin:0;display:flex;flex-direction:column;break-inside:avoid;page-break-inside:avoid;page-break-after:always;overflow:hidden;border-color:#9aa8b2}.blank-service-tables .service-section:last-child{page-break-after:auto}.blank-service-tables .service-section table{flex:1 1 auto;min-height:0;height:auto;color:#1f2933;overflow:hidden}.blank-service-tables .service-assessment-table td{height:34px;padding:4px;background:#fff}.blank-service-tables .service-record-table td{height:28px;padding:4px 3px;background:#fff}.blank-service-tables .service-assessment-table tbody tr:nth-child(even) td,.blank-service-tables .service-record-table tbody tr:nth-child(even) td{background:#f3f6f8}.blank-service-tables .service-assessment-table th,.blank-service-tables .service-record-table th{background:#dce6ed;color:#183b59;border-color:#8d9da8}.blank-service-tables .service-section-title{padding:6px 7px;flex:0 0 auto;background:#eef3f6;color:#183b59;border-color:#9aa8b2}.blank-service-tables .service-section-title span{background:#315d78;color:#fff}</style><div class="blank-service-tables"><section class="service-section"><div class="service-section-title"><span>02</span> Service request and assessment</div><table class="service-assessment-table"><thead><tr><th>Date</th><th>Issue / request reported</th><th>Diagnosis / assessment</th><th>Status</th><th>Completion date</th></tr></thead><tbody>${renderServiceAssessmentRows(record, true)}</tbody></table></section><section class="service-section"><div class="service-section-title"><span>03</span> Work, parts and equipment record</div><table class="service-record-table"><thead><tr><th class="item-number">No.</th><th>Part / service description</th><th>Action</th><th>Serial / asset no.</th><th>Employee initials / signature</th><th>IT Officer (IT Engineering) initials / signature</th></tr></thead><tbody>${renderServiceWorkRows(record, true)}</tbody></table></section></div>`;
}

export function flattenSpeccySections(sections = [], lines = []) {
  for (const section of sections) {
    if (isIgnoredSpeccySection(section.title)) continue;
    if (section.title) lines.push(section.title);
    for (const entry of section.entries || []) {
      if (entry.title || entry.value) lines.push(`${entry.title}: ${entry.value}`);
      flattenSpeccySections(entry.children || [], lines);
    }
    flattenSpeccySections(section.sections || [], lines);
  }
  return lines;
}

export async function renderEmployeeHtml(employee, title, body, options = {}) {
  const branding = await getBranding();
  const logoUrl = branding.logoPath ? `/uploads/${encodeURIComponent(path.basename(branding.logoPath))}` : "";
  const barePrint = options.barePrint === true;
  const autoPrint = options.autoPrint === true;
  const supersededBy = options.supersededBy || "";
  const supersededMark = supersededBy
    ? `<div class="superseded-watermark">${logoUrl ? `<img src="${logoUrl}" alt="">` : ""}<strong>SUPERSEDED</strong><span>Replaced by ${escapeHtml(supersededBy)}</span></div>`
    : "";
  const identityLine = !options.deviceDocument && (employee.employeeName || employee.department)
    ? `<p><strong>Employee:</strong> ${escapeHtml(employee.employeeName)} &nbsp; <strong>Department:</strong> ${escapeHtml(employee.department)}</p>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
  <style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#18243a;margin:0;font-size:10px;line-height:1.3;background:#fff}.document-header{border-bottom:3px solid #2563a6;padding:0 0 10px;margin-bottom:14px}.document-header h1{margin:0;color:#174a7c;font-size:23px;letter-spacing:.2px}.document-header div{font-size:10px;color:#52657d;margin-top:2px}.brand-lockup{display:flex;align-items:center;gap:10px}.brand-lockup img{width:42px;height:42px;object-fit:contain}.document-body h2{font-size:18px;color:#174a7c;margin:8px 0 10px;border-left:5px solid #f59e0b;padding-left:9px}.document-body h3{font-size:12px;color:#174a7c;margin:10px 0 5px}.document-body p{margin:6px 0}.print-page{page-break-after:always;padding:0}.print-page:last-child{page-break-after:auto}.identity-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin:8px 0 12px}.identity-grid div{border:1px solid #c9d8e8;border-top:3px solid #2d78b9;border-radius:4px;background:#f4f8fc;padding:7px;min-height:39px}.identity-grid strong{display:block;color:#2d6597;font-size:8px;text-transform:uppercase;letter-spacing:.3px;margin-bottom:3px}.spec-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 12px;align-items:start}.speccy-section{break-inside:auto;border:0;min-width:0;background:#fff;margin-bottom:8px}.speccy-section h3{margin:0;padding:6px 8px;background:#e8f2fb;border:1px solid #c2d7ea;border-bottom:0;border-radius:4px 4px 0 0;color:#174a7c;font-size:11px}.document-body table{width:100%;table-layout:auto;border-collapse:collapse;margin:0 0 5px}.document-body thead{display:table-header-group}.document-body tr{break-inside:avoid}.document-body tbody tr:nth-child(even){background:#f7fafc}.document-body td,.document-body th{border:1px solid #d4e0eb;padding:5px 7px;text-align:left;vertical-align:top;line-height:1.25;overflow-wrap:anywhere;word-break:break-word}.document-body th{width:28%;background:#edf4fa;color:#254d70;font-weight:700}.group-row th{background:#dcebf7;color:#174a7c;font-size:9px}.group-row td{background:#dcebf7}.compact-table th{width:25%}.service-table th{background:#1e6096;color:#fff;font-size:9px}.service-table td{height:48px}.signature-box{height:58px;border:1px solid #c9d8e8;border-radius:3px;background:#fbfdff;padding:6px;vertical-align:bottom}.signature-line{border-top:1px solid #52657d;margin-top:27px;padding-top:4px;font-size:8px;color:#52657d}.form-line{border-bottom:1px solid #52657d;display:inline-block;min-width:62%;height:16px}.service-document{border:1px solid #b9c7d5;background:#fff;padding:10px 12px;color:#243447}.service-control{display:grid;grid-template-columns:2fr 1fr .8fr .8fr;border:1px solid #9aabba;background:#f2f5f7;margin-bottom:10px}.service-control div{padding:5px 7px;border-right:1px solid #c4cfd8}.service-control div:last-child{border-right:0}.service-control span,.service-fields label{display:block;color:#5d6c7b;font-size:8px;text-transform:uppercase;letter-spacing:.45px;font-weight:700}.service-control strong{display:block;color:#183b59;font-size:9px;margin-top:2px}  .service-heading{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #315d78;padding:0 2px 9px;margin-bottom:10px}.service-page-banner{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #315d78;padding:3px 2px 8px;margin-bottom:10px;color:#315d78;font-size:10px}.service-page-banner span{color:#71808b;font-size:8px}.service-kicker{display:block;color:#6b7d8b;font-size:8px;letter-spacing:1px;text-transform:uppercase;font-weight:700}.service-heading h2{border:0;padding:0;margin:3px 0;color:#183b59;font-size:20px;letter-spacing:.2px}.service-heading p{margin:0;color:#637381;font-size:9px}.official-mark{width:45px;height:45px;border:2px solid #7890a1;border-radius:50%;display:grid;place-content:center;text-align:center;color:#315d78;font-weight:800;font-size:13px;line-height:11px}.official-mark small{font-size:5px;line-height:6px;letter-spacing:.5px}.service-section{border:1px solid #bdc9d2;margin:0 0 9px;break-inside:avoid}.service-section-title{background:#e8eef2;color:#234c67;border-bottom:1px solid #bdc9d2;padding:6px 8px;font-size:10px;font-weight:800;letter-spacing:.2px}.service-section-title span{display:inline-block;color:#fff;background:#315d78;border-radius:50%;width:17px;height:17px;line-height:17px;text-align:center;margin-right:6px;font-size:8px}.service-fields{display:grid;gap:0}.service-fields-three{grid-template-columns:repeat(3,1fr)}.service-fields-two{grid-template-columns:repeat(2,1fr)}.service-fields>div{min-height:34px;padding:6px 8px;border-right:1px solid #d0d9df;border-bottom:1px solid #d0d9df}.service-fields>div:nth-child(3n){border-right:0}.service-fields-two>div:nth-child(2n){border-right:0}.service-fields>div:nth-last-child(-n+3){border-bottom:0}.service-fields-two>div:nth-last-child(-n+2){border-bottom:0}.service-fields .field-wide{grid-column:1/-1;min-height:43px;border-right:0}  .service-fields strong{display:block;min-height:14px;margin-top:3px;font-size:10px;font-weight:600;color:#1f3547}.service-profile-fields>div{min-height:42px}.service-intake-table{table-layout:fixed;margin:0!important}.service-intake-table th{background:#315d78;color:#fff;border-color:#315d78;font-size:8px;text-transform:uppercase;letter-spacing:.15px}.service-intake-table th:nth-child(1){width:34%}.service-intake-table th:nth-child(2){width:25%}.service-intake-table th:nth-child(3){width:41%}.service-intake-table td{height:31px;border-color:#c9d4db}.service-intake-table tbody tr:nth-child(even) td{background:#f8fafb}.write-line{display:inline-block;border-bottom:1px solid #6c7b87;width:78%;height:13px}.write-line.short{width:65%}  .service-record-table{table-layout:fixed;margin:0!important}.service-record-table th,.service-assessment-table th{background:#315d78;color:#fff;border-color:#315d78;font-size:8px;text-transform:uppercase;letter-spacing:.15px}.service-record-table th:nth-child(1){width:5%}.service-record-table th:nth-child(2){width:25%}.service-record-table th:nth-child(3){width:12%}.service-record-table th:nth-child(4){width:16%}.service-record-table th:nth-child(5),.service-record-table th:nth-child(6){width:21%}.service-record-table td{height:35px;background:#fff;border-color:#c9d4db}.service-record-table tbody tr:nth-child(even) td{background:#f8fafb}.service-assessment-table{table-layout:fixed;margin:0!important}.service-assessment-table th:nth-child(1),.service-assessment-table th:nth-child(4),.service-assessment-table th:nth-child(5){width:13%}.service-assessment-table th:nth-child(2),.service-assessment-table th:nth-child(3){width:30.5%}.service-assessment-table td{height:34px;border-color:#c9d4db;vertical-align:top}.service-assessment-table tbody tr:nth-child(even) td{background:#f8fafb}.item-number{text-align:center!important}.service-note{padding:6px 8px;color:#5d6c7b;font-size:8px;background:#f8fafb;border-top:1px solid #d3dce2}.acknowledgement{padding:0 8px;color:#425466;font-size:9px}.service-signatures{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;padding:4px 8px 9px}.service-signature{min-width:0}.signature-space{height:27px;color:#315d78;font-size:8px;overflow:hidden}.signature-rule{border-top:1px solid #526b7a;margin-bottom:4px}.service-signature label,.service-signature small{display:block;font-size:8px;color:#425466}.service-signature label{font-weight:700}.service-signature small{margin-top:2px;color:#71808b}  .service-distribution{border-top:1px solid #bdc9d2;padding-top:6px;color:#6b7882;font-size:8px}.service-log-note{border:1px solid #cbd6dd;background:#f8fafb;padding:7px 8px;color:#5d6c7b;font-size:8px}.document-footer{margin-top:16px;border-top:1px solid #c9d8e8;padding-top:7px;color:#52657d;font-size:9px}.superseded-watermark{position:fixed;z-index:5;pointer-events:none;top:40%;left:5%;width:90%;transform:rotate(-25deg);border:4px double rgba(159,39,39,.32);border-radius:12px;color:rgba(159,39,39,.32);padding:16px;text-align:center;font-size:38px;letter-spacing:5px}.superseded-watermark img{display:block;width:52px;height:52px;object-fit:contain;margin:0 auto 5px;opacity:.65}.superseded-watermark strong,.superseded-watermark span{display:block}.superseded-watermark span{font-size:12px;letter-spacing:1px;margin-top:4px}.replacement-reference{border:1px solid #b54848;background:#fff7f7;color:#7f2525;padding:8px 10px;margin:8px 0;font-weight:700}.specification-number{color:#174a7c;font-weight:700}.superseded-document .document-body{position:relative;z-index:1}@media screen and (max-width:800px){body{margin:12px}.spec-grid{grid-template-columns:1fr}.identity-grid{grid-template-columns:1fr 1fr}.service-fields-three,.service-fields-two,.service-signatures{grid-template-columns:1fr}.service-fields>div{border-right:0}.service-record-table{font-size:8px}.service-record-table th,.service-record-table td{padding:4px}.service-document{padding:8px}.service-control{grid-template-columns:1fr 1fr}.service-control div:nth-child(2){border-right:0}}@media print{@page{size:A4;margin:12mm}.document-header,.document-footer{position:relative}.spec-grid{display:block}.speccy-section{break-inside:auto;margin-bottom:5px}.speccy-section h3{padding:4px 6px}.document-body table{margin:0 0 5px}.document-body td,.document-body th{padding:4px 6px}.screen-only{display:none}.service-document{border:0;padding:0}.service-section{break-inside:avoid}.service-record-table th,.service-record-table td{padding:5px 4px}}</style>
  </head><body class="${barePrint ? "bare-print" : ""}${supersededBy ? " superseded-document" : ""}">${barePrint ? "" : `<header class="document-header"><div class="brand-lockup">${logoUrl ? `<img src="${logoUrl}" alt="${escapeHtml(branding.companyName)} logo">` : ""}<div><h1>${escapeHtml(branding.companyName)}</h1><div>${escapeHtml(branding.tagline)}</div><div>${escapeHtml(branding.address)}</div></div></div></header>`}
  ${supersededMark}<main class="document-body">${barePrint ? "" : `<h2>${escapeHtml(title)}</h2>${identityLine}`}${body}</main>
  ${barePrint ? "" : `<footer class="document-footer">Prepared by ${escapeHtml(branding.developerName)}, ${escapeHtml(branding.developerRole)} | ${escapeHtml(branding.developerContact)}</footer>`}${autoPrint ? "<script>window.addEventListener('load', () => window.print())</script>" : ""}</body></html>`;
}

function findSpeccySection(sections = [], title) {
  for (const section of sections) {
    if (section.title?.toLowerCase() === title.toLowerCase()) return section;
    const nested = findSpeccySection(section.sections || [], title);
    if (nested) return nested;
    for (const entry of section.entries || []) {
      const entrySection = findSpeccySection(entry.children || [], title);
      if (entrySection) return entrySection;
    }
  }
  return null;
}

function findSpeccyEntry(section, title) {
  if (!section) return "";
  const entry = (section.entries || []).find((item) => item.title?.toLowerCase() === title.toLowerCase() && item.value);
  if (entry) return entry.value;
  for (const child of section.sections || []) {
    const value = findSpeccyEntry(child, title);
    if (value) return value;
  }
  for (const entry of section.entries || []) {
    const value = findSpeccyEntry({ sections: entry.children || [] }, title);
    if (value) return value;
  }
  return "";
}

function findSpeccyEntryInNamedSections(sections = [], sectionTitle, entryTitle) {
  for (const section of sections) {
    if (section.title?.toLowerCase() === sectionTitle.toLowerCase()) {
      const value = findSpeccyEntry(section, entryTitle);
      if (value) return value;
    }
    const nestedValue = findSpeccyEntryInNamedSections(section.sections || [], sectionTitle, entryTitle);
    if (nestedValue) return nestedValue;
    for (const entry of section.entries || []) {
      const entryValue = findSpeccyEntryInNamedSections(entry.children || [], sectionTitle, entryTitle);
      if (entryValue) return entryValue;
    }
  }
  return "";
}

function firstSpeccyChildTitleInNamedSections(sections = [], sectionTitle, excludedTitle = "") {
  for (const section of sections) {
    if (section.title?.toLowerCase() === sectionTitle.toLowerCase()) {
      const child = (section.sections || []).find((item) => item.title && item.title.toLowerCase() !== excludedTitle.toLowerCase());
      if (child) return child.title;
    }
    const nestedTitle = firstSpeccyChildTitleInNamedSections(section.sections || [], sectionTitle, excludedTitle);
    if (nestedTitle) return nestedTitle;
    for (const entry of section.entries || []) {
      const entryTitle = firstSpeccyChildTitleInNamedSections(entry.children || [], sectionTitle, excludedTitle);
      if (entryTitle) return entryTitle;
    }
  }
  return "";
}

function equipmentBrands(employee) {
  const sections = employee.rawReport?.sections || [];
  const brands = {
    processor: firstSpeccyChildTitleInNamedSections(sections, "CPU").split(/\s+/)[0] || String(employee.summary?.CPU || "").split(/\s+/)[0],
    memory: findSpeccyEntryInNamedSections(sections, "RAM", "Manufacturer"),
    motherboard: findSpeccyEntryInNamedSections(sections, "Motherboard", "Manufacturer"),
    graphics: findSpeccyEntryInNamedSections(sections, "Graphics", "Manufacturer"),
    storage: findSpeccyEntryInNamedSections(sections, "Hard drives", "Manufacturer"),
    monitor: findSpeccyEntryInNamedSections(sections, "Monitor", "Name")
  };
  return Object.fromEntries(Object.entries(brands).map(([key, value]) => [key, value || "Not reported"]));
}

export async function pdfFromEmployeeTag(employee, response, options = {}) {
  const branding = await getBranding();
  const document = new PDFDocument({ size: "A4", margin: 0 });
  response.type("application/pdf");
  response.setHeader("Content-Disposition", `inline; filename="${(employee.pcNumber || employee.employeeNumber || "pc-specification").replace(/\s+/g, "-")}.pdf"`);
  document.pipe(response);
  const blue = "#183b59";
  const summary = employee.summary || {};
  const brands = equipmentBrands(employee);
  const networkEntries = employee.networkInterfaces || [];
  const networkValue = (pattern, fallback) => networkEntries.find((entry) => pattern.test(`${entry.name || ""} ${entry.value || ""}`))?.value || fallback;
  const logoPath = branding.logoPath;
  const card = { x: 34, y: 34, width: 259, height: 366 };
  const padding = 12;
  const columnGap = 6;
  const columnWidth = (card.width - padding * 2 - columnGap) / 2;
  const fields = [
    ["PC / specification number", employee.pcNumber || employee.employeeNumber || "Not assigned"],
    ["Employee number", employee.employeeNumber || "Not assigned"],
    ["Employee", employee.employeeName || "Unnamed employee"],
    ["Role / department", `${employee.designation || "Not recorded"} / ${employee.department || "Not recorded"}`],
    ["Asset tag", employee.assetTag || "Not assigned"],
    ["PC serial", employee.serialNumber || "Not captured"],
    ["Operating system", summary["Operating System"] || "Not reported"],
    ["Processor", summary.CPU || "Not reported"],
    ["Processor brand", brands.processor],
    ["Memory", summary.RAM || "Not reported"],
    ["Memory brand", brands.memory],
    ["Storage", summary.Storage || "Not reported"],
    ["Graphics", summary.Graphics || "Not reported"],
    ["Motherboard brand", brands.motherboard],
    ["IP address", networkValue(/ipv4|ip address/i, employee.ipAddress || "Not captured")],
    ["MAC address", networkValue(/mac/i, employee.macAddress || "MAC not captured")]
  ];

  document.roundedRect(card.x, card.y, card.width, card.height, 8).fillAndStroke("#ffffff", "#9eb3c3");
  if (logoPath) {
    try { document.image(logoPath, card.x + padding, card.y + 14, { fit: [28, 28] }); } catch (error) { console.warn("Unable to add branding logo to PDF", error.message); }
  }
  const textX = card.x + padding + (logoPath ? 36 : 0);
  const textWidth = card.width - padding * 2 - (logoPath ? 36 : 0);
  document.fillColor(blue).fontSize(11).font("Helvetica-Bold").text(branding.companyName || "Company", textX, card.y + 16, { width: textWidth, ellipsis: true });
  document.fillColor("#52657d").fontSize(6).font("Helvetica").text(branding.address || "", textX, card.y + 31, { width: textWidth, ellipsis: true });
  document.moveTo(card.x + padding, card.y + 48).lineTo(card.x + card.width - padding, card.y + 48).lineWidth(1.5).stroke(blue);
  document.fillColor(blue).fontSize(10).font("Helvetica-Bold").text("PC SPECIFICATION TAG", card.x + padding, card.y + 58, { width: card.width - padding * 2, align: "center" });
  document.fillColor("#52657d").fontSize(6).font("Helvetica").text("Essential equipment identification record", card.x + padding, card.y + 72, { width: card.width - padding * 2, align: "center" });

  let gridY = card.y + 90;
  if (options.supersededBy) {
    document.roundedRect(card.x + padding, gridY, card.width - padding * 2, 22, 3).fillAndStroke("#fff1f1", "#b54848");
    document.fillColor("#7f2525").font("Helvetica-Bold").fontSize(7).text(`SUPERSEDED · Replaced by ${options.supersededBy}`, card.x + padding + 5, gridY + 7, { width: card.width - padding * 2 - 10, ellipsis: true, align: "center" });
    gridY += 28;
  }

  const rowHeight = 27;
  for (let index = 0; index < fields.length; index += 2) {
    const rowY = gridY + Math.floor(index / 2) * rowHeight;
    for (let column = 0; column < 2; column += 1) {
      const field = fields[index + column];
      if (!field) continue;
      const x = card.x + padding + column * (columnWidth + columnGap);
      document.roundedRect(x, rowY, columnWidth, rowHeight - 3, 3).fillAndStroke(index % 4 === 0 ? "#ffffff" : "#f7fafc", "#d4e0e8");
      document.fillColor("#52657d").font("Helvetica-Bold").fontSize(5).text(field[0].toUpperCase(), x + 5, rowY + 4, { width: columnWidth - 10, ellipsis: true });
      document.fillColor("#243447").font("Helvetica").fontSize(7).text(String(field[1]), x + 5, rowY + 13, { width: columnWidth - 10, height: 10, ellipsis: true });
    }
  }

  const footerY = card.y + card.height - 22;
  document.moveTo(card.x + padding, footerY - 5).lineTo(card.x + card.width - padding, footerY - 5).lineWidth(0.6).stroke("#c8d8e2");
  document.fillColor("#52657d").fontSize(6).text(
    `Prepared by ${branding.developerName || "Mujahidul Islam"}, ${branding.developerRole || "IT Officer (IT Engineering)"}`,
    card.x + padding,
    footerY,
    { width: card.width - padding * 2 - 34, ellipsis: true }
  );
  if (logoPath) {
    try { document.image(logoPath, card.x + card.width - padding - 24, footerY - 4, { fit: [24, 24] }); } catch (error) { console.warn("Unable to add branding seal to PDF", error.message); }
  }
  if (options.supersededBy) {
    document.save();
    document.opacity(0.1).fillColor("#9f2727").font("Helvetica-Bold").fontSize(26);
    document.rotate(-28, { origin: [card.x + card.width / 2, card.y + card.height / 2] })
      .text("SUPERSEDED", card.x + 18, card.y + card.height / 2 - 13, { width: card.width - 36, align: "center" });
    document.restore();
  }
  document.end();
}

export function pdfFromText(title, lines, response) {
  const document = new PDFDocument({ margin: 48 });
  response.type("application/pdf");
  response.setHeader("Content-Disposition", `inline; filename="${title.replace(/\s+/g, "-")}.pdf"`);
  document.pipe(response);
  document.fontSize(18).text(title).moveDown();
  lines.forEach((line) => document.fontSize(10).text(line).moveDown(0.35));
  document.end();
}
