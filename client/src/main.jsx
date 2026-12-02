import React from "react";
import { createRoot } from "react-dom/client";
import axios from "axios";
import "./styles.css";

const api = axios.create({ baseURL: "http://localhost:5000/api" });
const authQuery = (prefix = "?") => `${prefix}token=${encodeURIComponent(JSON.parse(localStorage.getItem("it-session") || "{}").token || "")}`;
const tabs = ["Overview", "Employees", "IP management", "Assets", "Maintenance", "Device services", "Branding", "Users"];
const employeeOption = (employee) => ({ value: employee._id, label: `${employee.employeeName} - ${employee.designation || "No designation"} / ${employee.department || "No department"}` });
const dateInputValue = (value) => value ? new Date(value).toISOString().slice(0, 10) : "";

function SignaturePad({ onChange }) {
  const ref = React.useRef(null);
  const drawing = React.useRef(false);
  const point = (event) => {
    const canvas = ref.current;
    const bounds = canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  };
  const start = (event) => { drawing.current = true; const context = ref.current.getContext("2d"); const p = point(event); context.beginPath(); context.moveTo(p.x, p.y); };
  const move = (event) => {
    if (!drawing.current) return;
    const context = ref.current.getContext("2d"); const p = point(event);
    context.lineTo(p.x, p.y); context.stroke(); onChange(ref.current.toDataURL("image/png"));
  };
  return <canvas ref={ref} width="420" height="100" className="signature-pad" onPointerDown={start} onPointerMove={move} onPointerUp={() => { drawing.current = false; }} />;
}

function SearchableSelect({ options, value, onChange, placeholder, required = false }) {
  const [query, setQuery] = React.useState("");
  const filtered = options.filter((option) => option.label.toLowerCase().includes(query.toLowerCase()));
  return <div className="search-select"><input value={query} placeholder={`Search ${placeholder}`} onChange={(event) => setQuery(event.target.value)} /><select required={required} value={value || ""} onChange={(event) => onChange(event.target.value || undefined)}><option value="">{placeholder}</option>{filtered.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>;
}

function Login({ onLogin }) {
  const [setup, setSetup] = React.useState(false);
  const [setupEnabled, setSetupEnabled] = React.useState(false);
  const [form, setForm] = React.useState({ name: "", email: "", password: "" });
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    api.get("/auth/setup-availability")
      .then(({ data }) => setSetupEnabled(data.enabled === true))
      .catch(() => setError("Unable to load first-run setup options"));
  }, []);
  const submit = async (event) => {
    event.preventDefault(); setError("");
    try {
      const { data } = await api.post(setup ? "/auth/setup" : "/auth/login", form);
      onLogin(data);
    } catch (requestError) { setError(requestError.response?.data?.message || "Unable to sign in"); }
  };
  return <main className="auth-shell"><form className="auth-card" onSubmit={submit}><p className="eyebrow">IT OPERATIONS</p><h1>{setup ? "Create administrator" : "Sign in"}</h1>
    {setup && <input placeholder="Full name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
    <input type="email" placeholder="Email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
    <input type="password" placeholder="Password (minimum 8 characters)" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
    {error && <p className="error">{error}</p>}<button>{setup ? "Create account" : "Continue"}</button>
    {setupEnabled && <button type="button" className="link-button" onClick={() => { setSetup(!setup); setError(""); }}>{setup ? "Back to sign in" : "First run? Create admin"}</button>}
  </form></main>;
}

function App() {
  const [session, setSession] = React.useState(() => JSON.parse(localStorage.getItem("it-session") || "null"));
  const [tab, setTab] = React.useState(() => localStorage.getItem("it-active-tab") || "Overview");
  const changeTab = (nextTab) => { localStorage.setItem("it-active-tab", nextTab); setTab(nextTab); };
  if (!session) return <Login onLogin={(value) => { localStorage.setItem("it-session", JSON.stringify(value)); setSession(value); }} />;
  const logout = () => { localStorage.removeItem("it-session"); setSession(null); };
  api.defaults.headers.common.Authorization = `Bearer ${session.token}`;
  return <main className="app-shell"><aside><p className="eyebrow">IT OPERATIONS</p><h2>Management</h2><nav>{tabs.map((item) => <button key={item} className={tab === item ? "active" : ""} onClick={() => changeTab(item)}>{item}</button>)}</nav><button className="link-button logout" onClick={logout}>Sign out</button></aside><section className="content"><header className="topbar"><div><p className="eyebrow">CONTROL CENTER</p><h1>{tab}</h1></div><span className="user-chip">{session.user.name} · {session.user.role}</span></header>{tab === "Overview" && <Overview setTab={changeTab} />}{tab === "Employees" && <Employees />}{tab === "IP management" && <IpManagement />}{tab === "Assets" && <Assets />}{tab === "Maintenance" && <Maintenance />}{tab === "Device services" && <DeviceServices />}{tab === "Branding" && <Branding />}{tab === "Users" && <Users />}</section></main>;
}

function Overview({ setTab }) {
  const [stats, setStats] = React.useState({ employees: 0, assets: 0, maintenance: 0, free: 0 });
  React.useEffect(() => { Promise.all([api.get("/employees"), api.get("/assets"), api.get("/maintenance"), api.get("/ip/summary")]).then(([e, a, m, i]) => setStats({ employees: e.data.length, assets: a.data.length, maintenance: m.data.length, free: i.data.free })).catch(console.error); }, []);
  return <><section className="cards"><article><span>PC profiles</span><strong>{stats.employees}</strong></article><article><span>Registered assets</span><strong>{stats.assets}</strong></article><article><span>Open/service records</span><strong>{stats.maintenance}</strong></article><article><span>Free IP addresses</span><strong>{stats.free}</strong></article></section><section className="panel callout"><h2>Operational documents</h2><p className="muted">Use employee profiles to print PC specifications and create IT Service Acknowledge records with individual signatures.</p><button onClick={() => setTab("Employees")}>Open employee profiles</button><a className="button secondary" href={`http://localhost:5000/api/export/workbook${authQuery()}`} target="_blank" rel="noreferrer">Export Excel workbook</a></section></>;
}

function EmployeeEditPanel({ employee, onSave, onCancel }) {
  const [form, setForm] = React.useState({ employeeName: employee.employeeName || "", designation: employee.designation || "", department: employee.department || "", ipAddress: employee.ipAddress || "", macAddress: employee.macAddress || "", assetTag: employee.assetTag || "", status: employee.status || "assigned" });
  return <section className="employee-edit-panel"><div className="panel-heading"><div><h3>Edit PC profile</h3><p className="muted">Employee number and imported Speccy report data remain unchanged.</p></div><button type="button" className="secondary" onClick={onCancel}>Cancel</button></div><form className="inline-form" onSubmit={(event) => { event.preventDefault(); onSave(form); }}><input required placeholder="Employee name" value={form.employeeName} onChange={(event) => setForm({ ...form, employeeName: event.target.value })} /><input placeholder="Designation" value={form.designation} onChange={(event) => setForm({ ...form, designation: event.target.value })} /><input placeholder="Department" value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} /><input placeholder="IP address" value={form.ipAddress} onChange={(event) => setForm({ ...form, ipAddress: event.target.value })} /><input placeholder="MAC address" value={form.macAddress} onChange={(event) => setForm({ ...form, macAddress: event.target.value })} /><input placeholder="Asset tag" value={form.assetTag} onChange={(event) => setForm({ ...form, assetTag: event.target.value })} /><select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="assigned">Assigned</option><option value="available">Available</option><option value="maintenance">Maintenance</option><option value="retired">Retired</option></select><button>Save profile</button></form></section>;
}

function Employees() {
  const [items, setItems] = React.useState([]); const [selected, setSelected] = React.useState([]); const [search, setSearch] = React.useState(""); const [message, setMessage] = React.useState(""); const [editing, setEditing] = React.useState(null); const [replacementEmployeeId, setReplacementEmployeeId] = React.useState(""); const [replacementFile, setReplacementFile] = React.useState(null); const [replacing, setReplacing] = React.useState(false);
  const load = () => api.get("/employees").then(({ data }) => setItems(data)).catch((error) => setMessage(error.response?.data?.message || "Unable to load employees"));
  React.useEffect(() => { load(); }, []);
  const importReports = () => api.post("/employees/import").then(({ data }) => setMessage(`${data.count} reports imported`)).then(load).catch((error) => setMessage(error.response?.data?.message || "Import failed"));
  const replacePc = async (event) => {
    event.preventDefault();
    if (!replacementEmployeeId || !replacementFile) return;
    const formElement = event.currentTarget;
    const formData = new FormData();
    formData.append("report", replacementFile);
    formData.append("replaceEmployeeId", replacementEmployeeId);
    setReplacing(true);
    try {
      const { data } = await api.post("/employees/import", formData);
      setMessage(`PC replaced. Previous specification ${data.previousPcNumber} is retained in history.`);
      setReplacementEmployeeId("");
      setReplacementFile(null);
      formElement.reset();
      await load();
    } catch (error) {
      setMessage(error.response?.data?.message || "Unable to replace PC");
    } finally {
      setReplacing(false);
    }
  };
  const networkDetails = (item) => {
    const entries = item.networkInterfaces || [];
    const find = (pattern) => entries.find((entry) => pattern.test(`${entry.name || ""} ${entry.value || ""}`));
    const ip = find(/ipv4|ip address|ipv6/i);
    const mac = find(/mac/i);
    const adapter = find(/adapter|interface|connection/i);
    return {
      primary: ip?.value || item.ipAddress || "Network not reported",
      secondary: [adapter?.value, mac?.value || item.macAddress || "MAC not captured"].filter(Boolean).join(" • ")
    };
  };
  const filtered = items.filter((item) => {
    const network = networkDetails(item);
    return `${item.employeeName} ${item.designation} ${item.department} ${item.summary?.CPU || ""} ${network.primary} ${network.secondary}`.toLowerCase().includes(search.toLowerCase());
  });
  const bulkStickerUrl = `http://localhost:5000/api/employees/stickers/bulk?ids=${selected.join(",")}${authQuery("&")}`;
  const bulkDocumentUrl = (type) => `http://localhost:5000/api/documents/bulk?ids=${selected.join(",")}&type=${type}${authQuery("&")}`;
  const toggle = (id) => setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  const deleteEmployee = async (item) => { if (!window.confirm(`Delete PC profile for ${item.employeeName}?`)) return; try { await api.delete(`/employees/${item._id}`); setSelected((current) => current.filter((id) => id !== item._id)); setMessage("Employee profile deleted"); load(); } catch (error) { setMessage(error.response?.data?.message || "Unable to delete employee profile"); } };
  const saveEmployee = async (form) => { try { const { data } = await api.patch(`/employees/${editing._id}`, form); setEditing(null); setMessage("Employee profile updated"); setItems((current) => current.map((item) => item._id === data._id ? { ...item, ...data } : item)); } catch (error) { setMessage(error.response?.data?.message || "Unable to update employee profile"); } };
  return <section className="panel employees-panel"><div className="panel-heading employees-heading"><div><h2>PC profiles</h2><p className="muted">Select profiles to print asset tags or documents in bulk.</p></div><button onClick={importReports}>Import Speccy XML folder</button></div>{editing && <EmployeeEditPanel employee={editing} onSave={saveEmployee} onCancel={() => setEditing(null)} />}<section className="panel"><h3>Replace a PC from Speccy XML</h3><p className="muted">Choose the existing employee profile. The current specification is archived before the new PC details are applied.</p><form className="inline-form" onSubmit={replacePc}><select required value={replacementEmployeeId} onChange={(event) => setReplacementEmployeeId(event.target.value)}><option value="">Select existing PC profile</option>{items.map((item) => <option key={item._id} value={item._id}>{item.employeeName} · {item.department || "No department"} · {item.pcNumber || "PC number pending"}</option>)}</select><input required type="file" accept=".xml,application/xml,text/xml" onChange={(event) => setReplacementFile(event.target.files?.[0] || null)} /><button disabled={replacing || !replacementEmployeeId || !replacementFile}>{replacing ? "Replacing..." : "Upload and replace PC"}</button></form></section><div className="employee-bulk-actions"><span>{selected.length} selected</span><a className="button secondary" href={selected.length ? bulkStickerUrl : undefined} onClick={(event) => { if (!selected.length) event.preventDefault(); }} target="_blank" rel="noreferrer">Bulk asset tags</a><a className="button secondary" href={selected.length ? bulkDocumentUrl("specification-tag") : undefined} onClick={(event) => { if (!selected.length) event.preventDefault(); }} target="_blank" rel="noreferrer">Bulk spec tags (4/A4)</a><a className="button secondary" href={selected.length ? bulkDocumentUrl("specification") : undefined} onClick={(event) => { if (!selected.length) event.preventDefault(); }} target="_blank" rel="noreferrer">Bulk PC information</a><a className="button secondary" href={selected.length ? bulkDocumentUrl("service") : undefined} onClick={(event) => { if (!selected.length) event.preventDefault(); }} target="_blank" rel="noreferrer">Bulk service forms</a></div><input className="employee-search" placeholder="Search employee, designation, department, CPU, or network" value={search} onChange={(event) => setSearch(event.target.value)} />{message && <p className="muted">{message}</p>}<div className="employee-table"><div className="employee-table-header"><span>Select</span><span>Employee</span><span>Role / department</span><span>Network</span><span>Print</span></div>{filtered.map((item) => { const network = networkDetails(item); return <div className="employee-row" key={item._id}><label className="employee-check"><input type="checkbox" checked={selected.includes(item._id)} onChange={() => toggle(item._id)} aria-label={`Select ${item.employeeName}`} /><span></span></label><div className="employee-identity"><strong>{item.employeeName}</strong><small>Employee: {item.employeeNumber || "Assigning number..."}</small><small>PC: {item.pcNumber || "PC number pending"}</small></div><div className="employee-role"><strong>{item.designation || "Designation not recorded"}</strong><small>{item.department || "Department not recorded"}</small></div><div className="employee-network"><strong>{network.primary}</strong><small>{network.secondary}</small></div><div className="employee-actions"><a href={`http://localhost:5000/api/employees/${item._id}/sticker${authQuery()}`} target="_blank" rel="noreferrer">Asset tag</a><a href={`http://localhost:5000/api/documents/${item._id}/specification${authQuery()}`} target="_blank" rel="noreferrer">PDF</a><a href={`http://localhost:5000/api/documents/${item._id}/specification?format=html&token=${encodeURIComponent(JSON.parse(localStorage.getItem("it-session")).token)}`} target="_blank" rel="noreferrer">Information</a><a href={`http://localhost:5000/api/documents/${item._id}/service-form${authQuery()}`} target="_blank" rel="noreferrer">Service form</a>{item.specificationHistory?.length > 0 && <details><summary>Older specs ({item.specificationHistory.length})</summary>{item.specificationHistory.map((version) => <div key={version.pcNumber}><strong>{version.pcNumber} · superseded</strong><a href={`http://localhost:5000/api/documents/${item._id}/specification/${encodeURIComponent(version.pcNumber)}?format=html${authQuery("&")}`} target="_blank" rel="noreferrer">Information</a><a href={`http://localhost:5000/api/documents/${item._id}/specification/${encodeURIComponent(version.pcNumber)}${authQuery()}`} target="_blank" rel="noreferrer">PDF</a></div>)}</details>}<button type="button" onClick={() => setEditing(item)}>Edit</button><button type="button" className="danger-action" onClick={() => deleteEmployee(item)}>Delete</button></div></div>; })}</div></section>;
}

function AvailableIpList({ items }) {
  const [query, setQuery] = React.useState("");
  const [range, setRange] = React.useState("");
  const [page, setPage] = React.useState(1);
  const pageSize = 50;
  const ranges = [...new Set(items.map((item) => item.range))].sort();
  const filtered = items.filter((item) =>
    (!range || item.range === range) &&
    (!query || `${item.ipAddress} ${item.range} ${item.gateway}`.toLowerCase().includes(query.toLowerCase()))
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  React.useEffect(() => { setPage(1); }, [query, range]);
  React.useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);
  return <section className="panel"><div className="panel-heading"><div><h2>Unused IP addresses</h2><p className="muted">{filtered.length} available address{filtered.length === 1 ? "" : "es"}</p></div><div className="ip-list-count">{page} / {pageCount}</div></div><div className="ip-list-controls"><input placeholder="Search IP, range, or gateway" value={query} onChange={(event) => setQuery(event.target.value)} /><select value={range} onChange={(event) => setRange(event.target.value)}><option value="">All ranges</option>{ranges.map((item) => <option key={item} value={item}>{item}</option>)}</select></div>{visible.length ? <div className="ip-list-table"><div className="ip-list-header"><span>IP address</span><span>Range</span><span>Gateway</span><span>Speed</span></div>{visible.map((item) => <div className="ip-list-row" key={`${item.range}-${item.ipAddress}`}><strong>{item.ipAddress}</strong><span>{item.range}</span><span>{item.gateway || "Not set"}</span><span>{item.downloadMbps ?? "—"} / {item.uploadMbps ?? "—"} Mbps</span></div>)}</div> : <p className="muted">No unused IP addresses match the current filter.</p>}{filtered.length > pageSize && <div className="ip-list-pagination"><button type="button" className="secondary" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Showing {(page - 1) * pageSize + 1}-{Math.min(page * pageSize, filtered.length)} of {filtered.length}</span><button type="button" className="secondary" disabled={page === pageCount} onClick={() => setPage((value) => value + 1)}>Next</button></div>}</section>;
}

function IpManagement() {
  const emptyRange = { name: "", startIp: "", endIp: "", gateway: "", downloadMbps: "", uploadMbps: "" };
  const emptyAssignment = { range: "", ipAddress: "", macAddress: "", deviceType: "computer", deviceName: "", employee: "" };
  const [data, setData] = React.useState({ ranges: [], assignments: [], employeeNetworks: [], availableIps: [], total: 0, used: 0, free: 0 });
  const [employees, setEmployees] = React.useState([]);
  const [range, setRange] = React.useState(emptyRange);
  const [assignment, setAssignment] = React.useState(emptyAssignment);
  const [editingRangeId, setEditingRangeId] = React.useState("");
  const [editingId, setEditingId] = React.useState("");
  const [message, setMessage] = React.useState("");
  const load = () => Promise.all([api.get("/ip/summary"), api.get("/employees")]).then(([summary, employeeResponse]) => { setData(summary.data); setEmployees(employeeResponse.data); }).catch((error) => setMessage(error.response?.data?.message || "Unable to load IP data"));
  React.useEffect(() => { load(); }, []);
  const saveRange = async (event) => {
    event.preventDefault();
    try {
      const payload = { name: range.name, startIp: range.startIp, endIp: range.endIp, gateway: range.gateway, speedLimit: { downloadMbps: Number(range.downloadMbps), uploadMbps: Number(range.uploadMbps), mode: "recorded" } };
      if (editingRangeId) await api.patch(`/ip/ranges/${editingRangeId}`, payload);
      else await api.post("/ip/ranges", payload);
      setRange(emptyRange);
      setEditingRangeId("");
      setMessage(editingRangeId ? "IP range updated" : "IP range added");
      load();
    } catch (error) { setMessage(error.response?.data?.message || "Unable to save range"); }
  };
  const editRange = (item) => { setRange({ name: item.name || "", startIp: item.startIp || "", endIp: item.endIp || "", gateway: item.gateway || "", downloadMbps: item.speedLimit?.downloadMbps ?? "", uploadMbps: item.speedLimit?.uploadMbps ?? "" }); setEditingRangeId(item._id); setMessage(""); };
  const deleteRange = async (item) => {
    if (!window.confirm(`Delete IP range "${item.name}"?`)) return;
    try { await api.delete(`/ip/ranges/${item._id}`); setMessage("IP range deleted"); load(); } catch (error) { setMessage(error.response?.data?.message || "Unable to delete range"); }
  };
  const deleteAssignment = async (item) => {
    if (!window.confirm(`Delete assignment for ${item.ipAddress}?`)) return;
    try { await api.delete(`/ip/assignments/${item._id}`); setMessage("IP assignment deleted"); load(); } catch (error) { setMessage(error.response?.data?.message || "Unable to delete IP assignment"); }
  };
  const addAssignment = async (event) => { event.preventDefault(); try { if (editingId) await api.patch(`/ip/assignments/${editingId}`, assignment); else await api.post("/ip/assignments", assignment); setAssignment(emptyAssignment); setEditingId(""); load(); } catch (error) { setMessage(error.response?.data?.message || "Unable to save IP assignment"); } };
  const editAssignment = (item) => { setAssignment({ range: item.range?._id || item.range, ipAddress: item.ipAddress, macAddress: item.macAddress || "", deviceType: item.deviceType, deviceName: item.deviceName || "", employee: item.employee?._id || item.employee || "" }); setEditingId(item._id); };
  return <><section className="cards compact"><article><span>Total usable</span><strong>{data.total}</strong></article><article><span>Used</span><strong>{data.used}</strong></article><article><span>Free</span><strong>{data.free}</strong></article></section><section className="panel"><h2>{editingRangeId ? "Edit IP range" : "Add IP range"}</h2><form className="inline-form" onSubmit={saveRange}><input required placeholder="Name" value={range.name} onChange={(e) => setRange({ ...range, name: e.target.value })} /><input required placeholder="Starting IP e.g. 192.168.55.1" value={range.startIp} onChange={(e) => setRange({ ...range, startIp: e.target.value })} /><input required placeholder="Ending IP e.g. 192.168.55.254" value={range.endIp} onChange={(e) => setRange({ ...range, endIp: e.target.value })} /><input placeholder="Gateway" value={range.gateway} onChange={(e) => setRange({ ...range, gateway: e.target.value })} /><input type="number" placeholder="Download Mbps" value={range.downloadMbps} onChange={(e) => setRange({ ...range, downloadMbps: e.target.value })} /><input type="number" placeholder="Upload Mbps" value={range.uploadMbps} onChange={(e) => setRange({ ...range, uploadMbps: e.target.value })} /><button>{editingRangeId ? "Save range" : "Add range"}</button>{editingRangeId && <button type="button" className="secondary" onClick={() => { setRange(emptyRange); setEditingRangeId(""); }}>Cancel</button>}</form>{message && <p className="error">{message}</p>}</section><section className="panel"><h2>Configured IP ranges</h2><div className="table">{data.ranges.map((item) => <div className="row" key={item._id}><strong>{item.name}</strong><span>{item.startIp && item.endIp ? `${item.startIp} - ${item.endIp}` : item.cidr}</span><span>Gateway: {item.gateway || "Not set"}</span><span>{item.speedLimit?.downloadMbps || 0}/{item.speedLimit?.uploadMbps || 0} Mbps</span><span className="actions"><button className="link-button" onClick={() => editRange(item)}>Edit</button><button className="link-button" onClick={() => deleteRange(item)}>Delete</button></span></div>)}</div></section><AvailableIpList items={data.availableIps} /><section className="panel"><h2>{editingId ? "Edit IP assignment" : "Assign device IP"}</h2><form className="inline-form" onSubmit={addAssignment}><select required value={assignment.range} onChange={(e) => setAssignment({ ...assignment, range: e.target.value })}><option value="">Select range</option>{data.ranges.map((item) => <option key={item._id} value={item._id}>{item.name} ({item.startIp && item.endIp ? `${item.startIp} - ${item.endIp}` : item.cidr})</option>)}</select><input required placeholder="IP address" value={assignment.ipAddress} onChange={(e) => setAssignment({ ...assignment, ipAddress: e.target.value })} /><input placeholder="MAC address" value={assignment.macAddress} onChange={(e) => setAssignment({ ...assignment, macAddress: e.target.value })} /><select value={assignment.deviceType} onChange={(e) => setAssignment({ ...assignment, deviceType: e.target.value })}><option>computer</option><option>router</option><option>attendance device</option><option>printer</option><option>other</option></select><input placeholder="Device name" value={assignment.deviceName} onChange={(e) => setAssignment({ ...assignment, deviceName: e.target.value })} /><SearchableSelect options={employees.map(employeeOption)} value={assignment.employee} onChange={(value) => setAssignment({ ...assignment, employee: value })} placeholder="No employee" /><button>{editingId ? "Save changes" : "Assign IP"}</button>{editingId && <button type="button" className="secondary" onClick={() => { setEditingId(""); setAssignment(emptyAssignment); }}>Cancel</button>}</form></section><section className="panel"><h2>Assignments</h2><div className="table">{data.assignments.map((item) => <div className="row" key={item._id}><strong>{item.ipAddress}</strong><span>{item.macAddress || "MAC not recorded"}</span><span>{item.deviceType}</span><span>{item.deviceName || item.hostname || "Unnamed device"}</span><span>{item.employee?.employeeName || "No employee"} · {item.status}</span><span className="actions"><button className="link-button" onClick={() => editAssignment(item)}>Edit</button><button className="link-button" onClick={() => deleteAssignment(item)}>Delete</button></span></div>)}</div></section><section className="panel"><h2>Employee network information</h2><p className="muted">Imported from each employee's Speccy Network section and stored in MongoDB.</p><div className="table">{data.employeeNetworks.map((item) => <div className="row" key={item.employee}><strong>{item.employeeName}</strong><span>{item.employeeNumber || "No STL number"}</span><span>{item.ipAddress || "IP not captured"}</span><span>{item.macAddress || "MAC not captured"}</span><span>{item.adapter || item.gateway || item.source}</span></div>)}</div></section></>;
}

function Assets() {
  const [items, setItems] = React.useState([]); const [employees, setEmployees] = React.useState([]); const [form, setForm] = React.useState({ assetTag: "", type: "UPS", name: "", serialNumber: "", assignedEmployee: "" }); const [message, setMessage] = React.useState("");
  const load = () => Promise.all([api.get("/assets"), api.get("/employees")]).then(([assets, employeeResponse]) => { setItems(assets.data); setEmployees(employeeResponse.data); }).catch(console.error); React.useEffect(() => { load(); }, []);
  const add = async (event) => { event.preventDefault(); try { await api.post("/assets", form); setForm({ assetTag: "", type: "UPS", name: "", serialNumber: "" }); setMessage("Asset added"); load(); } catch (error) { setMessage(error.response?.data?.message || "Unable to add asset"); } };
  return <><section className="panel"><h2>Add equipment / UPS</h2><form className="inline-form" onSubmit={add}><input required placeholder="Asset tag e.g. UPS-001" value={form.assetTag} onChange={(e) => setForm({ ...form, assetTag: e.target.value })} /><input required placeholder="Type: UPS, monitor..." value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} /><input required placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><input placeholder="Serial number" value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} /><SearchableSelect options={employees.map(employeeOption)} value={form.assignedEmployee} onChange={(value) => setForm({ ...form, assignedEmployee: value })} placeholder="Unassigned" /><button>Add asset</button></form><p className="muted">{message}</p></section><section className="panel"><h2>Asset register</h2><div className="table">{items.map((item) => <div className="row" key={item._id}><strong>{item.assetTag}</strong><span>{item.type}</span><span>{item.name}</span><span>{item.serialNumber || "No serial number"}</span><span>{item.assignedEmployee?.employeeName || "Unassigned"}</span><span className="actions"><a href={`http://localhost:5000/api/assets/${item._id}/barcode${authQuery()}`} target="_blank" rel="noreferrer">Barcode</a><a href={`http://localhost:5000/api/assets/${item._id}/sticker${authQuery()}`} target="_blank" rel="noreferrer">Sticker</a></span></div>)}</div></section></>;
}

function DeviceServices() {
  const emptyForm = {
    asset: "", deviceType: "Other IT issue", deviceName: "", brand: "", model: "",
    serialNumber: "", assetTag: "", location: "", site: "", section: "", requesterName: "",
    affectedEquipment: [{ name: "", assetTag: "", serialNumber: "" }],
    issue: "", diagnosis: "",
    assessmentRows: [{ date: "", request: "", diagnosis: "", status: "open", completedDate: "" }],
    items: [{ description: "", action: "serviced", serialNumber: "", employeeSignature: "", technicianSignature: "" }]
  };
  const [records, setRecords] = React.useState([]);
  const [form, setForm] = React.useState(emptyForm);
  const [editingId, setEditingId] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [siteFilter, setSiteFilter] = React.useState("");
  const [sectionFilter, setSectionFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [message, setMessage] = React.useState("");

  const load = () => api.get("/maintenance")
    .then(({ data }) => {
      setRecords(data.filter((record) => record.serviceScope === "device"));
    })
    .catch((error) => setMessage(error.response?.data?.message || "Unable to load universal service records"));
  React.useEffect(() => { load(); }, []);

  const reset = () => { setEditingId(""); setForm(emptyForm); };
  const save = async (event) => {
    event.preventDefault();
    try {
      const firstAssessment = form.assessmentRows[0] || {};
      const payload = {
        ...form,
        serviceScope: "device",
        employee: undefined,
        asset: form.asset || undefined,
        site: form.site.trim(),
        section: form.section.trim(),
        affectedEquipment: form.affectedEquipment.filter((item) => item.name.trim() || item.assetTag.trim() || item.serialNumber.trim()),
        issue: firstAssessment.request || form.issue,
        diagnosis: firstAssessment.diagnosis || form.diagnosis,
        status: firstAssessment.status || "open",
        items: form.items.filter((item) => item.description.trim())
      };
      if (editingId) await api.patch(`/maintenance/${editingId}`, payload);
      else await api.post("/maintenance", payload);
      setMessage(editingId ? "Universal service record updated" : "Universal service record saved");
      reset();
      load();
    } catch (error) {
      setMessage(error.response?.data?.message || "Unable to save universal service record");
    }
  };
  const editRecord = (record) => {
    setEditingId(record._id);
    setForm({
      asset: record.asset?._id || record.asset || "",
      deviceType: record.deviceType || "Other IT issue",
      deviceName: record.deviceName || "",
      brand: record.brand || "",
      model: record.model || "",
      serialNumber: record.serialNumber || "",
      assetTag: record.assetTag || record.asset?.assetTag || "",
      location: record.location || "",
      site: record.site || record.location || "",
      section: record.section || "",
      requesterName: record.requesterName || "",
      affectedEquipment: record.affectedEquipment?.length ? record.affectedEquipment.map((item) => ({ ...item })) : [{ name: record.deviceName || "", assetTag: record.assetTag || record.asset?.assetTag || "", serialNumber: record.serialNumber || "" }],
      issue: record.issue || "",
      diagnosis: record.diagnosis || "",
      assessmentRows: record.assessmentRows?.length ? record.assessmentRows.map((item) => ({ ...item, date: dateInputValue(item.date), completedDate: dateInputValue(item.completedDate) })) : [{ date: dateInputValue(record.openedAt), request: record.issue || "", diagnosis: record.diagnosis || "", status: record.status || "open", completedDate: dateInputValue(record.completedAt) }],
      items: record.items?.length ? record.items : [{ description: "", action: "serviced", serialNumber: "", employeeSignature: "", technicianSignature: "" }]
    });
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const deleteRecord = async (record) => {
    if (!window.confirm(`Delete service record for ${record.deviceName || record.deviceType || "this IT issue"}?`)) return;
    try {
      await api.delete(`/maintenance/${record._id}`);
      setMessage("Universal service record deleted");
      load();
    } catch (error) {
      setMessage(error.response?.data?.message || "Unable to delete universal service record");
    }
  };
  const updateAssessment = (index, key, value) => setForm({ ...form, assessmentRows: form.assessmentRows.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item) });
  const updateItem = (index, key, value) => setForm({ ...form, items: form.items.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item) });
  const updateAffectedEquipment = (index, key, value) => setForm({ ...form, affectedEquipment: form.affectedEquipment.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item) });
  const sites = [...new Set(records.map((record) => record.site || record.location).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const sections = [...new Set(records.map((record) => record.section).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const filteredRecords = records.filter((record) => {
    const status = record.assessmentRows?.[0]?.status || record.status;
    const site = record.site || record.location || "";
    const equipment = (record.affectedEquipment || []).map((item) => `${item.name || ""} ${item.assetTag || ""} ${item.serialNumber || ""}`).join(" ");
    const text = `${record.deviceType || ""} ${record.deviceName || ""} ${equipment} ${record.site || ""} ${record.section || ""} ${record.brand || ""} ${record.model || ""} ${record.serialNumber || ""} ${record.issue || ""}`.toLowerCase();
    return (!statusFilter || status === statusFilter) && (!siteFilter || site === siteFilter) && (!sectionFilter || record.section === sectionFilter) && text.includes(search.toLowerCase());
  });

  return <><section className="panel"><div className="panel-heading"><div><h2>{editingId ? "Edit universal service record" : "New universal service record"}</h2><p className="muted">Log any IT issue, network service, attendance device, or other equipment.</p></div><div><a className="button secondary" href={`http://localhost:5000/api/documents/blank-universal-service-form${authQuery()}`} target="_blank" rel="noreferrer">Print blank universal form</a><a className="button secondary" href={`http://localhost:5000/api/documents/blank-device-service-tables${authQuery()}`} target="_blank" rel="noreferrer">Print blank tables</a></div></div>
    <form onSubmit={save}>
      <div className="inline-form">
        <select value={form.deviceType} onChange={(event) => setForm({ ...form, deviceType: event.target.value })}>
          <option value="">Select service category</option><option>Internet / network problem</option><option>Attendance machine</option><option>Computer / workstation</option><option>CCTV camera / DVR / NVR</option><option>Access control device</option><option>Network switch / router</option><option>Printer / scanner</option><option>Server / NAS</option><option>UPS</option><option>Telephone / intercom</option><option>Other</option><option>Other IT issue</option>
        </select>
        <input required list="universal-service-sites" placeholder="Site / location" value={form.site} onChange={(event) => setForm({ ...form, site: event.target.value })} />
        <datalist id="universal-service-sites">{sites.map((site) => <option key={site} value={site} />)}</datalist>
        <input list="universal-service-sections" placeholder="Section / department" value={form.section} onChange={(event) => setForm({ ...form, section: event.target.value })} />
        <datalist id="universal-service-sections">{sections.map((section) => <option key={section} value={section} />)}</datalist>
        <input placeholder="Requester name" value={form.requesterName} onChange={(event) => setForm({ ...form, requesterName: event.target.value })} />
      </div>
      <div className="maintenance-table-editor"><h3>Affected equipment or services (optional)</h3>
        {form.affectedEquipment.map((item, index) => <div className="inline-form affected-equipment-row" key={index}>
          <input placeholder="Equipment / service name" value={item.name} onChange={(event) => updateAffectedEquipment(index, "name", event.target.value)} />
          <input placeholder="Asset tag (optional)" value={item.assetTag} onChange={(event) => updateAffectedEquipment(index, "assetTag", event.target.value)} />
          <input placeholder="Serial number (optional)" value={item.serialNumber} onChange={(event) => updateAffectedEquipment(index, "serialNumber", event.target.value)} />
          {form.affectedEquipment.length > 1 && <button type="button" className="link-button" onClick={() => setForm({ ...form, affectedEquipment: form.affectedEquipment.filter((_, itemIndex) => itemIndex !== index) })}>Remove</button>}
        </div>)}
        <button type="button" className="link-button" onClick={() => setForm({ ...form, affectedEquipment: [...form.affectedEquipment, { name: "", assetTag: "", serialNumber: "" }] })}>+ Add another affected device / service</button>
      </div>
      <div className="maintenance-table-editor"><h3>Service request and assessment</h3>
        {form.assessmentRows.map((item, index) => <div className="maintenance-assessment-row" key={index}>
          <input type="date" value={item.date} onChange={(event) => updateAssessment(index, "date", event.target.value)} />
          <input required placeholder="Issue / request" value={item.request} onChange={(event) => updateAssessment(index, "request", event.target.value)} />
          <input placeholder="Diagnosis / assessment" value={item.diagnosis} onChange={(event) => updateAssessment(index, "diagnosis", event.target.value)} />
          <select value={item.status} onChange={(event) => updateAssessment(index, "status", event.target.value)}><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>
          <input type="date" value={item.completedDate} onChange={(event) => updateAssessment(index, "completedDate", event.target.value)} />
        </div>)}
        <button type="button" className="link-button" onClick={() => setForm({ ...form, assessmentRows: [...form.assessmentRows, { date: "", request: "", diagnosis: "", status: "open", completedDate: "" }] })}>+ Add assessment row</button>
      </div>
      {form.items.map((item, index) => <div className="inline-form" key={index}>
        <input placeholder="Part or service" value={item.description} onChange={(event) => updateItem(index, "description", event.target.value)} />
        <select value={item.action} onChange={(event) => updateItem(index, "action", event.target.value)}><option>serviced</option><option>repaired</option><option>replaced</option><option>inspected</option></select>
        <input placeholder="Serial / asset number" value={item.serialNumber} onChange={(event) => updateItem(index, "serialNumber", event.target.value)} />
        <label>Requester signature<SignaturePad onChange={(value) => updateItem(index, "employeeSignature", value)} /></label>
        <label>IT Officer signature<SignaturePad onChange={(value) => updateItem(index, "technicianSignature", value)} /></label>
      </div>)}
      <button type="button" className="link-button" onClick={() => setForm({ ...form, items: [...form.items, { description: "", action: "serviced", serialNumber: "", employeeSignature: "", technicianSignature: "" }] })}>+ Add another part or service</button>
      <div><button>{editingId ? "Update service record" : "Save service record"}</button>{editingId && <button type="button" className="secondary" onClick={reset}>Cancel edit</button>}</div>
    </form><p className="muted">{message}</p>
  </section>
  <section className="panel"><div className="panel-heading"><div><h2>Universal service history</h2><p className="muted">{filteredRecords.length} of {records.length} records</p></div></div>
    <div className="ip-list-controls universal-service-filters"><input placeholder="Search site, section, affected service, or issue" value={search} onChange={(event) => setSearch(event.target.value)} /><select value={siteFilter} onChange={(event) => setSiteFilter(event.target.value)}><option value="">All sites</option>{sites.map((site) => <option key={site} value={site}>{site}</option>)}</select><select value={sectionFilter} onChange={(event) => setSectionFilter(event.target.value)}><option value="">All sections</option>{sections.map((section) => <option key={section} value={section}>{section}</option>)}</select><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></div>
    <div className="maintenance-history-table universal-history-table"><div className="maintenance-history-header"><span>Site / section</span><span>Service category</span><span>Affected equipment / service</span><span>Status</span><span>Opened</span><span>Actions</span></div>
      {filteredRecords.map((record) => <div className="maintenance-history-row" key={record._id}><div className="universal-history-site"><strong>{record.site || record.location || "Site not recorded"}</strong><small>{record.section || "Section not recorded"}</small></div><span>{record.deviceType || "Other IT issue"}</span><span>{record.affectedEquipment?.map((item) => item.name).filter(Boolean).join(", ") || record.deviceName || "Site-wide / general issue"}</span><span className="maintenance-status">{record.assessmentRows?.[0]?.status || record.status}</span><span>{new Date(record.openedAt).toLocaleDateString()}</span><div className="actions"><a className="maintenance-action maintenance-action-document" href={`http://localhost:5000/api/documents/device/${record._id}${authQuery()}`} target="_blank" rel="noreferrer">Print</a><button type="button" className="maintenance-action maintenance-action-edit" onClick={() => editRecord(record)}>Edit</button><button type="button" className="maintenance-action maintenance-action-delete" onClick={() => deleteRecord(record)}>Delete</button></div></div>)}
    </div>
  </section></>;
}

function Maintenance() {
  const [employees, setEmployees] = React.useState([]); const [records, setRecords] = React.useState([]); const [editingId, setEditingId] = React.useState(""); const [search, setSearch] = React.useState(""); const [statusFilter, setStatusFilter] = React.useState(""); const [form, setForm] = React.useState({ employee: "", issue: "", diagnosis: "", assessmentRows: [{ date: "", request: "", diagnosis: "", status: "open", completedDate: "" }], items: [{ description: "", action: "serviced", serialNumber: "", employeeSignature: "", technicianSignature: "" }] }); const [message, setMessage] = React.useState("");
  const load = () => Promise.all([api.get("/employees"), api.get("/maintenance")]).then(([e, m]) => { setEmployees(e.data); setRecords(m.data); }).catch(console.error); React.useEffect(() => { load(); }, []);
  const add = async (event) => { event.preventDefault(); try { const firstAssessment = form.assessmentRows[0] || {}; const items = form.items.filter((item) => item.description.trim()); const payload = { ...form, items, issue: firstAssessment.request || form.issue, diagnosis: firstAssessment.diagnosis || form.diagnosis, status: firstAssessment.status || form.status }; if (editingId) await api.patch(`/maintenance/${editingId}`, payload); else await api.post("/maintenance", payload); setEditingId(""); setMessage(editingId ? "Service record updated" : "Service record saved"); load(); } catch (error) { setMessage(error.response?.data?.message || "Unable to save record"); } };
  const editRecord = (record) => { setEditingId(record._id); setForm({ employee: record.employee?._id || record.employee || "", issue: record.issue || "", diagnosis: record.diagnosis || "", assessmentRows: record.assessmentRows?.length ? record.assessmentRows.map((item) => ({ ...item, date: dateInputValue(item.date), completedDate: dateInputValue(item.completedDate) })) : [{ date: dateInputValue(record.openedAt), request: record.issue || "", diagnosis: record.diagnosis || "", status: record.status || "open", completedDate: dateInputValue(record.completedAt) }], items: record.items?.length ? record.items : [{ description: "", action: "serviced", serialNumber: "", employeeSignature: "", technicianSignature: "" }] }); setMessage(""); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const cancelEdit = () => { setEditingId(""); setForm({ employee: "", issue: "", diagnosis: "", assessmentRows: [{ date: "", request: "", diagnosis: "", status: "open", completedDate: "" }], items: [{ description: "", action: "serviced", serialNumber: "", employeeSignature: "", technicianSignature: "" }] }); };
  const deleteRecord = async (record) => { if (!window.confirm(`Delete service record for ${record.employee?.employeeName || "this employee"}?`)) return; try { await api.delete(`/maintenance/${record._id}`); setMessage("Service record deleted"); load(); } catch (error) { setMessage(error.response?.data?.message || "Unable to delete service record"); } };
  const filteredRecords = records.filter((item) => { const status = item.assessmentRows?.[0]?.status || item.status; const text = `${item.employee?.employeeName || ""} ${item.issue || ""} ${item.diagnosis || ""}`.toLowerCase(); return (!statusFilter || status === statusFilter) && text.includes(search.toLowerCase()); });
  const updateItem = (index, key, value) => setForm({ ...form, items: form.items.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item) });
  const addItem = () => setForm({ ...form, items: [...form.items, { description: "", action: "serviced", serialNumber: "", employeeSignature: "", technicianSignature: "" }] });
  const updateAssessment = (index, key, value) => setForm({ ...form, assessmentRows: form.assessmentRows.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item) });
  const addAssessment = () => setForm({ ...form, assessmentRows: [...form.assessmentRows, { date: "", request: "", diagnosis: "", status: "open", completedDate: "" }] });
  return <><section className="panel"><div className="panel-heading"><h2>{editingId ? "Edit service record" : "New IT Service Acknowledge"}</h2><a className="button secondary" href={`http://localhost:5000/api/documents/blank-service-tables${authQuery()}`} target="_blank" rel="noreferrer">Print blank service tables</a></div><form onSubmit={add}><SearchableSelect required options={employees.map(employeeOption)} value={form.employee} onChange={(value) => setForm({ ...form, employee: value })} placeholder="Select employee" /><div className="maintenance-table-editor"><h3>Service request and assessment</h3>{form.assessmentRows.map((item, index) => <div className="maintenance-assessment-row" key={index}><input type="date" value={item.date} onChange={(e) => updateAssessment(index, "date", e.target.value)} /><input required placeholder="Issue / request" value={item.request} onChange={(e) => updateAssessment(index, "request", e.target.value)} /><input placeholder="Diagnosis / assessment" value={item.diagnosis} onChange={(e) => updateAssessment(index, "diagnosis", e.target.value)} /><select value={item.status} onChange={(e) => updateAssessment(index, "status", e.target.value)}><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select><input type="date" value={item.completedDate} onChange={(e) => updateAssessment(index, "completedDate", e.target.value)} /></div>)}<button type="button" className="link-button" onClick={addAssessment}>+ Add assessment row</button></div>{form.items.map((item, index) => <div className="inline-form" key={index}><input placeholder="Part or service (optional)" value={item.description} onChange={(e) => updateItem(index, "description", e.target.value)} /><select value={item.action} onChange={(e) => updateItem(index, "action", e.target.value)}><option>serviced</option><option>repaired</option><option>replaced</option><option>inspected</option></select><input placeholder="Serial number" value={item.serialNumber} onChange={(e) => updateItem(index, "serialNumber", e.target.value)} /><label>Employee signature<SignaturePad onChange={(value) => updateItem(index, "employeeSignature", value)} /></label><label>IT Officer (IT Engineering) Signature<SignaturePad onChange={(value) => updateItem(index, "technicianSignature", value)} /></label></div>)}<button type="button" className="link-button" onClick={addItem}>+ Add another part or service</button><button>{editingId ? "Update service record" : "Save service record"}</button>{editingId && <button type="button" className="secondary" onClick={cancelEdit}>Cancel edit</button>}</form><p className="muted">{message}</p></section><section className="panel"><div className="panel-heading"><div><h2>Service history</h2><p className="muted">{filteredRecords.length} of {records.length} records</p></div></div><div className="ip-list-controls"><input placeholder="Search employee, issue, or diagnosis" value={search} onChange={(event) => setSearch(event.target.value)} /><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></div><div className="maintenance-history-table"><div className="maintenance-history-header"><span>Employee</span><span>Issue / request</span><span>Status</span><span>Opened</span><span>Actions</span></div>{filteredRecords.map((item) => <div className="maintenance-history-row" key={item._id}><strong>{item.employee?.employeeName}</strong><span>{item.issue}</span><span className="maintenance-status">{item.assessmentRows?.[0]?.status || item.status}</span><span>{new Date(item.openedAt).toLocaleDateString()}</span><div className="actions"><a className="maintenance-action maintenance-action-document" href={`http://localhost:5000/api/documents/${item.employee?._id}/service/${item._id}${authQuery()}`} target="_blank" rel="noreferrer">Acknowledge</a><a className="maintenance-action maintenance-action-document" href={`http://localhost:5000/api/documents/${item.employee?._id}/service/${item._id}/tables${authQuery()}`} target="_blank" rel="noreferrer">Tables</a><button type="button" className="maintenance-action maintenance-action-edit" onClick={() => editRecord(item)}>Edit</button><button type="button" className="maintenance-action maintenance-action-delete" onClick={() => deleteRecord(item)}>Delete</button></div></div>)}</div></section></>;
}

function Branding() {
  const [form, setForm] = React.useState({ companyName: "", address: "", tagline: "", developerName: "", developerRole: "", developerContact: "" }); const [logo, setLogo] = React.useState(null); const [message, setMessage] = React.useState("");
  React.useEffect(() => { api.get("/branding").then(({ data }) => setForm(data)).catch(console.error); }, []);
  const save = async (event) => { event.preventDefault(); try { const payload = new FormData(); Object.entries(form).forEach(([key, value]) => payload.append(key, value || "")); if (logo) payload.append("logo", logo); await api.put("/branding", payload, { headers: { "Content-Type": "multipart/form-data" } }); setMessage("Branding saved"); } catch (error) { setMessage(error.response?.data?.message || "Unable to save branding"); } };
  return <section className="panel"><h2>Company branding and document footer</h2><form onSubmit={save}><input placeholder="Company name" value={form.companyName || ""} onChange={(e) => setForm({ ...form, companyName: e.target.value })} /><input placeholder="Address" value={form.address || ""} onChange={(e) => setForm({ ...form, address: e.target.value })} /><input placeholder="Tagline" value={form.tagline || ""} onChange={(e) => setForm({ ...form, tagline: e.target.value })} /><input type="file" accept="image/*" onChange={(e) => setLogo(e.target.files[0])} /><hr /><input placeholder="Developer name" value={form.developerName || ""} onChange={(e) => setForm({ ...form, developerName: e.target.value })} /><input placeholder="Developer role" value={form.developerRole || ""} onChange={(e) => setForm({ ...form, developerRole: e.target.value })} /><input placeholder="Developer contact" value={form.developerContact || ""} onChange={(e) => setForm({ ...form, developerContact: e.target.value })} /><button>Save branding</button></form><p className="muted">{message}</p></section>;
}

function Users() {
  const [users, setUsers] = React.useState([]); const [form, setForm] = React.useState({ name: "", email: "", password: "", role: "technician" }); const [message, setMessage] = React.useState("");
  const load = () => api.get("/auth/users").then(({ data }) => setUsers(data)).catch((error) => setMessage(error.response?.data?.message || "Only administrators can manage users"));
  React.useEffect(() => { load(); }, []);
  const add = async (event) => { event.preventDefault(); try { await api.post("/auth/users", form); setForm({ name: "", email: "", password: "", role: "technician" }); setMessage("User created"); load(); } catch (error) { setMessage(error.response?.data?.message || "Unable to create user"); } };
  return <><section className="panel"><h2>Add user and role</h2><form className="inline-form" onSubmit={add}><input required placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><input required type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /><input required minLength="8" type="password" placeholder="Temporary password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="admin">Admin</option><option value="it_manager">IT manager</option><option value="technician">Technician</option><option value="viewer">Viewer</option></select><button>Create user</button></form><p className="muted">{message}</p></section><section className="panel"><h2>Users</h2><div className="table">{users.map((item) => <div className="row" key={item._id}><strong>{item.name}</strong><span>{item.email}</span><span>{item.role}</span><span>{item.active ? "Active" : "Inactive"}</span></div>)}</div></section></>;
}

createRoot(document.getElementById("root")).render(<App />);
