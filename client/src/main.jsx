import React from "react";
import { createRoot } from "react-dom/client";
import axios from "axios";
import "./styles.css";

const api = axios.create({ baseURL: "http://localhost:5000/api" });
const authQuery = (prefix = "?") => `${prefix}token=${encodeURIComponent(JSON.parse(localStorage.getItem("it-session") || "{}").token || "")}`;
const tabs = ["Overview", "Employees", "IP management", "Assets", "Maintenance", "Branding", "Users"];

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
  const [tab, setTab] = React.useState("Overview");
  if (!session) return <Login onLogin={(value) => { localStorage.setItem("it-session", JSON.stringify(value)); setSession(value); }} />;
  const logout = () => { localStorage.removeItem("it-session"); setSession(null); };
  api.defaults.headers.common.Authorization = `Bearer ${session.token}`;
  return <main className="app-shell"><aside><p className="eyebrow">IT OPERATIONS</p><h2>Management</h2><nav>{tabs.map((item) => <button key={item} className={tab === item ? "active" : ""} onClick={() => setTab(item)}>{item}</button>)}</nav><button className="link-button logout" onClick={logout}>Sign out</button></aside><section className="content"><header className="topbar"><div><p className="eyebrow">CONTROL CENTER</p><h1>{tab}</h1></div><span className="user-chip">{session.user.name} · {session.user.role}</span></header>{tab === "Overview" && <Overview setTab={setTab} />}{tab === "Employees" && <Employees />}{tab === "IP management" && <IpManagement />}{tab === "Assets" && <Assets />}{tab === "Maintenance" && <Maintenance />}{tab === "Branding" && <Branding />}{tab === "Users" && <Users />}</section></main>;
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
  const [items, setItems] = React.useState([]); const [selected, setSelected] = React.useState([]); const [search, setSearch] = React.useState(""); const [message, setMessage] = React.useState(""); const [editing, setEditing] = React.useState(null);
  const load = () => api.get("/employees").then(({ data }) => setItems(data)).catch((error) => setMessage(error.response?.data?.message || "Unable to load employees"));
  React.useEffect(() => { load(); }, []);
  const importReports = () => api.post("/employees/import").then(({ data }) => setMessage(`${data.count} reports imported`)).then(load).catch((error) => setMessage(error.response?.data?.message || "Import failed"));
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
  return <section className="panel employees-panel"><div className="panel-heading employees-heading"><div><h2>PC profiles</h2><p className="muted">Select profiles to print asset tags or documents in bulk.</p></div><button onClick={importReports}>Import Speccy XML folder</button></div>{editing && <EmployeeEditPanel employee={editing} onSave={saveEmployee} onCancel={() => setEditing(null)} />}<div className="employee-bulk-actions"><span>{selected.length} selected</span><a className="button secondary" href={selected.length ? bulkStickerUrl : undefined} onClick={(event) => { if (!selected.length) event.preventDefault(); }} target="_blank" rel="noreferrer">Bulk asset tags</a><a className="button secondary" href={selected.length ? bulkDocumentUrl("specification-tag") : undefined} onClick={(event) => { if (!selected.length) event.preventDefault(); }} target="_blank" rel="noreferrer">Bulk spec tags (4/A4)</a><a className="button secondary" href={selected.length ? bulkDocumentUrl("specification") : undefined} onClick={(event) => { if (!selected.length) event.preventDefault(); }} target="_blank" rel="noreferrer">Bulk PC information</a><a className="button secondary" href={selected.length ? bulkDocumentUrl("service") : undefined} onClick={(event) => { if (!selected.length) event.preventDefault(); }} target="_blank" rel="noreferrer">Bulk service forms</a></div><input className="employee-search" placeholder="Search employee, designation, department, CPU, or network" value={search} onChange={(event) => setSearch(event.target.value)} />{message && <p className="muted">{message}</p>}<div className="employee-table"><div className="employee-table-header"><span>Select</span><span>Employee</span><span>Role / department</span><span>Network</span><span>Print</span></div>{filtered.map((item) => { const network = networkDetails(item); return <div className="employee-row" key={item._id}><label className="employee-check"><input type="checkbox" checked={selected.includes(item._id)} onChange={() => toggle(item._id)} aria-label={`Select ${item.employeeName}`} /><span></span></label><div className="employee-identity"><strong>{item.employeeName}</strong><small>{item.employeeNumber || "Assigning number..."}</small></div><div className="employee-role"><strong>{item.designation || "Designation not recorded"}</strong><small>{item.department || "Department not recorded"}</small></div><div className="employee-network"><strong>{network.primary}</strong><small>{network.secondary}</small></div><div className="employee-actions"><a href={`http://localhost:5000/api/employees/${item._id}/sticker${authQuery()}`} target="_blank" rel="noreferrer">Asset tag</a><a href={`http://localhost:5000/api/documents/${item._id}/specification${authQuery()}`} target="_blank" rel="noreferrer">PDF</a><a href={`http://localhost:5000/api/documents/${item._id}/specification?format=html&token=${encodeURIComponent(JSON.parse(localStorage.getItem("it-session")).token)}`} target="_blank" rel="noreferrer">Information</a><a href={`http://localhost:5000/api/documents/${item._id}/service-form${authQuery()}`} target="_blank" rel="noreferrer">Service form</a><button type="button" onClick={() => setEditing(item)}>Edit</button><button type="button" className="danger-action" onClick={() => deleteEmployee(item)}>Delete</button></div></div>; })}</div></section>;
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
  return <><section className="cards compact"><article><span>Total usable</span><strong>{data.total}</strong></article><article><span>Used</span><strong>{data.used}</strong></article><article><span>Free</span><strong>{data.free}</strong></article></section><section className="panel"><h2>{editingRangeId ? "Edit IP range" : "Add IP range"}</h2><form className="inline-form" onSubmit={saveRange}><input required placeholder="Name" value={range.name} onChange={(e) => setRange({ ...range, name: e.target.value })} /><input required placeholder="Starting IP e.g. 192.168.55.1" value={range.startIp} onChange={(e) => setRange({ ...range, startIp: e.target.value })} /><input required placeholder="Ending IP e.g. 192.168.55.254" value={range.endIp} onChange={(e) => setRange({ ...range, endIp: e.target.value })} /><input placeholder="Gateway" value={range.gateway} onChange={(e) => setRange({ ...range, gateway: e.target.value })} /><input type="number" placeholder="Download Mbps" value={range.downloadMbps} onChange={(e) => setRange({ ...range, downloadMbps: e.target.value })} /><input type="number" placeholder="Upload Mbps" value={range.uploadMbps} onChange={(e) => setRange({ ...range, uploadMbps: e.target.value })} /><button>{editingRangeId ? "Save range" : "Add range"}</button>{editingRangeId && <button type="button" className="secondary" onClick={() => { setRange(emptyRange); setEditingRangeId(""); }}>Cancel</button>}</form>{message && <p className="error">{message}</p>}</section><section className="panel"><h2>Configured IP ranges</h2><div className="table">{data.ranges.map((item) => <div className="row" key={item._id}><strong>{item.name}</strong><span>{item.startIp && item.endIp ? `${item.startIp} - ${item.endIp}` : item.cidr}</span><span>Gateway: {item.gateway || "Not set"}</span><span>{item.speedLimit?.downloadMbps || 0}/{item.speedLimit?.uploadMbps || 0} Mbps</span><span className="actions"><button className="link-button" onClick={() => editRange(item)}>Edit</button><button className="link-button" onClick={() => deleteRange(item)}>Delete</button></span></div>)}</div></section><AvailableIpList items={data.availableIps} /><section className="panel"><h2>{editingId ? "Edit IP assignment" : "Assign device IP"}</h2><form className="inline-form" onSubmit={addAssignment}><select required value={assignment.range} onChange={(e) => setAssignment({ ...assignment, range: e.target.value })}><option value="">Select range</option>{data.ranges.map((item) => <option key={item._id} value={item._id}>{item.name} ({item.startIp && item.endIp ? `${item.startIp} - ${item.endIp}` : item.cidr})</option>)}</select><input required placeholder="IP address" value={assignment.ipAddress} onChange={(e) => setAssignment({ ...assignment, ipAddress: e.target.value })} /><input placeholder="MAC address" value={assignment.macAddress} onChange={(e) => setAssignment({ ...assignment, macAddress: e.target.value })} /><select value={assignment.deviceType} onChange={(e) => setAssignment({ ...assignment, deviceType: e.target.value })}><option>computer</option><option>router</option><option>attendance device</option><option>printer</option><option>other</option></select><input placeholder="Device name" value={assignment.deviceName} onChange={(e) => setAssignment({ ...assignment, deviceName: e.target.value })} /><SearchableSelect options={employees.map((item) => ({ value: item._id, label: item.employeeName }))} value={assignment.employee} onChange={(value) => setAssignment({ ...assignment, employee: value })} placeholder="No employee" /><button>{editingId ? "Save changes" : "Assign IP"}</button>{editingId && <button type="button" className="secondary" onClick={() => { setEditingId(""); setAssignment(emptyAssignment); }}>Cancel</button>}</form></section><section className="panel"><h2>Assignments</h2><div className="table">{data.assignments.map((item) => <div className="row" key={item._id}><strong>{item.ipAddress}</strong><span>{item.macAddress || "MAC not recorded"}</span><span>{item.deviceType}</span><span>{item.deviceName || item.hostname || "Unnamed device"}</span><span>{item.employee?.employeeName || "No employee"} · {item.status}</span><span className="actions"><button className="link-button" onClick={() => editAssignment(item)}>Edit</button><button className="link-button" onClick={() => deleteAssignment(item)}>Delete</button></span></div>)}</div></section><section className="panel"><h2>Employee network information</h2><p className="muted">Imported from each employee's Speccy Network section and stored in MongoDB.</p><div className="table">{data.employeeNetworks.map((item) => <div className="row" key={item.employee}><strong>{item.employeeName}</strong><span>{item.employeeNumber || "No STL number"}</span><span>{item.ipAddress || "IP not captured"}</span><span>{item.macAddress || "MAC not captured"}</span><span>{item.adapter || item.gateway || item.source}</span></div>)}</div></section></>;
}

function Assets() {
  const [items, setItems] = React.useState([]); const [employees, setEmployees] = React.useState([]); const [form, setForm] = React.useState({ assetTag: "", type: "UPS", name: "", serialNumber: "", assignedEmployee: "" }); const [message, setMessage] = React.useState("");
  const load = () => Promise.all([api.get("/assets"), api.get("/employees")]).then(([assets, employeeResponse]) => { setItems(assets.data); setEmployees(employeeResponse.data); }).catch(console.error); React.useEffect(() => { load(); }, []);
  const add = async (event) => { event.preventDefault(); try { await api.post("/assets", form); setForm({ assetTag: "", type: "UPS", name: "", serialNumber: "" }); setMessage("Asset added"); load(); } catch (error) { setMessage(error.response?.data?.message || "Unable to add asset"); } };
  return <><section className="panel"><h2>Add equipment / UPS</h2><form className="inline-form" onSubmit={add}><input required placeholder="Asset tag e.g. UPS-001" value={form.assetTag} onChange={(e) => setForm({ ...form, assetTag: e.target.value })} /><input required placeholder="Type: UPS, monitor..." value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} /><input required placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><input placeholder="Serial number" value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} /><SearchableSelect options={employees.map((item) => ({ value: item._id, label: item.employeeName }))} value={form.assignedEmployee} onChange={(value) => setForm({ ...form, assignedEmployee: value })} placeholder="Unassigned" /><button>Add asset</button></form><p className="muted">{message}</p></section><section className="panel"><h2>Asset register</h2><div className="table">{items.map((item) => <div className="row" key={item._id}><strong>{item.assetTag}</strong><span>{item.type}</span><span>{item.name}</span><span>{item.serialNumber || "No serial number"}</span><span>{item.assignedEmployee?.employeeName || "Unassigned"}</span><span className="actions"><a href={`http://localhost:5000/api/assets/${item._id}/barcode${authQuery()}`} target="_blank" rel="noreferrer">Barcode</a><a href={`http://localhost:5000/api/assets/${item._id}/sticker${authQuery()}`} target="_blank" rel="noreferrer">Sticker</a></span></div>)}</div></section></>;
}

function Maintenance() {
  const [employees, setEmployees] = React.useState([]); const [records, setRecords] = React.useState([]); const [form, setForm] = React.useState({ employee: "", issue: "", diagnosis: "", assessmentRows: [{ date: "", request: "", diagnosis: "", status: "open", completedDate: "" }], items: [{ description: "", action: "serviced", serialNumber: "", employeeSignature: "", technicianSignature: "" }] }); const [message, setMessage] = React.useState("");
  const load = () => Promise.all([api.get("/employees"), api.get("/maintenance")]).then(([e, m]) => { setEmployees(e.data); setRecords(m.data); }).catch(console.error); React.useEffect(() => { load(); }, []);
  const add = async (event) => { event.preventDefault(); try { const firstAssessment = form.assessmentRows[0] || {}; await api.post("/maintenance", { ...form, issue: firstAssessment.request || form.issue, diagnosis: firstAssessment.diagnosis || form.diagnosis }); setMessage("Service record saved"); load(); } catch (error) { setMessage(error.response?.data?.message || "Unable to save record"); } };
  const updateItem = (index, key, value) => setForm({ ...form, items: form.items.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item) });
  const addItem = () => setForm({ ...form, items: [...form.items, { description: "", action: "serviced", serialNumber: "", employeeSignature: "", technicianSignature: "" }] });
  const updateAssessment = (index, key, value) => setForm({ ...form, assessmentRows: form.assessmentRows.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item) });
  const addAssessment = () => setForm({ ...form, assessmentRows: [...form.assessmentRows, { date: "", request: "", diagnosis: "", status: "open", completedDate: "" }] });
  return <><section className="panel"><div className="panel-heading"><h2>New IT Service Acknowledge</h2><a className="button secondary" href={`http://localhost:5000/api/documents/blank-service-tables${authQuery()}`} target="_blank" rel="noreferrer">Print blank service tables</a></div><form onSubmit={add}><SearchableSelect required options={employees.map((item) => ({ value: item._id, label: item.employeeName }))} value={form.employee} onChange={(value) => setForm({ ...form, employee: value })} placeholder="Select employee" /><div className="maintenance-table-editor"><h3>Service request and assessment</h3>{form.assessmentRows.map((item, index) => <div className="maintenance-assessment-row" key={index}><input type="date" value={item.date} onChange={(e) => updateAssessment(index, "date", e.target.value)} /><input required placeholder="Issue / request" value={item.request} onChange={(e) => updateAssessment(index, "request", e.target.value)} /><input placeholder="Diagnosis / assessment" value={item.diagnosis} onChange={(e) => updateAssessment(index, "diagnosis", e.target.value)} /><select value={item.status} onChange={(e) => updateAssessment(index, "status", e.target.value)}><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select><input type="date" value={item.completedDate} onChange={(e) => updateAssessment(index, "completedDate", e.target.value)} /></div>)}<button type="button" className="link-button" onClick={addAssessment}>+ Add assessment row</button></div>{form.items.map((item, index) => <div className="inline-form" key={index}><input required placeholder="Part or service" value={item.description} onChange={(e) => updateItem(index, "description", e.target.value)} /><select value={item.action} onChange={(e) => updateItem(index, "action", e.target.value)}><option>serviced</option><option>repaired</option><option>replaced</option><option>inspected</option></select><input placeholder="Serial number" value={item.serialNumber} onChange={(e) => updateItem(index, "serialNumber", e.target.value)} /><label>Employee signature<SignaturePad onChange={(value) => updateItem(index, "employeeSignature", value)} /></label><label>IT Officer (IT Engineering) Signature<SignaturePad onChange={(value) => updateItem(index, "technicianSignature", value)} /></label></div>)}<button type="button" className="link-button" onClick={addItem}>+ Add another part or service</button><button>Save service record</button></form><p className="muted">{message}</p></section><section className="panel"><h2>Service history</h2><div className="table">{records.map((item) => <div className="row" key={item._id}><strong>{item.employee?.employeeName}</strong><span>{item.issue}</span><span>{item.status}</span><span>{new Date(item.openedAt).toLocaleDateString()}</span><span className="actions"><a href={`http://localhost:5000/api/documents/${item.employee?._id}/service/${item._id}${authQuery()}`} target="_blank" rel="noreferrer">Acknowledge form</a><a href={`http://localhost:5000/api/documents/${item.employee?._id}/service/${item._id}/tables${authQuery()}`} target="_blank" rel="noreferrer">Print tables only</a></span></div>)}</div></section></>;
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
