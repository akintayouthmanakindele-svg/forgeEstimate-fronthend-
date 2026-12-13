import React, { useState } from "react";
import * as T from "./tools.js";
import { prefillFor, STAGES, nextStep } from "./link.js";

const today = () => new Date().toISOString().slice(0, 10);
const S = (k, l, t = "text", extra = {}) => ({ k, l, t, ...extra });
const YN = ["written", "verbal", "none"];

export const TOOLS = [
  { id: "cvr", icon: "📉", title: "Margin Bleed Detector", blurb: "Compare cost against value earned and see your real final margin.",
    params: [S("contractValue", "Contract value", "number"), S("budgetCost", "Budgeted total cost", "number"), S("pctComplete", "Work complete %", "number"), S("costToDate", "Actual cost so far", "number"), S("forecastToComplete", "Cost still to spend (optional)", "number")],
    run: (p) => T.cvr(p) },
  { id: "claims", icon: "🧾", title: "Variation & Claims Recovery", blurb: "Value your variations and see how much you can realistically recover.",
    params: [S("noticeLimitDays", "Notice deadline (days)", "number", { def: 28 })],
    tables: [{ k: "rows", l: "Variations", cols: [S("desc", "Description"), S("qty", "Qty", "number"), S("rate", "Rate", "number"), S("instruction", "Instruction", "select", { opts: YN }), S("noticeDays", "Days until notice", "number")] }],
    run: (p, t) => T.claims(p, t.rows) },
  { id: "sub", icon: "👷", title: "Subcontractor Ledger", blurb: "What you owe each subcontractor after retention and back-charges.",
    tables: [{ k: "rows", l: "Subcontractors", cols: [S("sub", "Name"), S("contractSum", "Contract sum", "number"), S("certified", "Certified to date", "number"), S("retentionPct", "Retention %", "number"), S("backcharges", "Back-charges", "number"), S("paid", "Paid to date", "number")] }],
    run: (p, t) => T.subLedger(t.rows) },
  { id: "recon", icon: "🧱", title: "Site Material Reconciliation", blurb: "Find waste and missing material: delivered, counted and allowed.",
    tables: [{ k: "rows", l: "Materials", cols: [S("material", "Material"), S("unit", "Unit"), S("boqQty", "Quantity needed (BOQ)", "number"), S("delivered", "Delivered", "number"), S("stockCounted", "Stock counted now", "number"), S("allowancePct", "Waste allowance %", "number"), S("unitCost", "Unit cost", "number")] }],
    run: (p, t) => T.materialRecon(t.rows) },
  { id: "bid", icon: "⚖️", title: "Bid Levelling", blurb: "Compare up to three bids on equal terms. Missing items are filled in.",
    params: [S("bidderA", "Bidder A name"), S("bidderB", "Bidder B name"), S("bidderC", "Bidder C name")],
    tables: [{ k: "rows", l: "Items (enter each bidder's unit rate, 0 if not priced)", cols: [S("item", "Item"), S("qty", "Qty", "number"), S("a", "Rate A", "number"), S("b", "Rate B", "number"), S("c", "Rate C", "number")] }],
    run: (p, t) => T.bidLevel(p, t.rows) },
  { id: "ipc", icon: "📄", title: "Interim Payment Certificate", blurb: "Work out the net amount due for this valuation.",
    params: [S("retentionPct", "Retention %", "number", { def: 5 }), S("materialsOnSite", "Materials on site", "number"), S("approvedVariations", "Approved variations", "number"), S("advanceRecovered", "Advance recovered to date", "number"), S("previouslyCertified", "Previously certified (net)", "number"), S("taxPct", "Tax %", "number")],
    tables: [{ k: "rows", l: "Work items", cols: [S("item", "Item"), S("amount", "Contract amount", "number"), S("prevPct", "Previous %", "number"), S("curPct", "Complete now %", "number")] }],
    run: (p, t) => T.ipc(p, t.rows) },
  { id: "diff", icon: "🔀", title: "Revision Compare", blurb: "See what changed in cost between two versions of a BOQ.",
    tables: [{ k: "old", l: "Old revision", cols: [S("item", "Item"), S("qty", "Qty", "number"), S("rate", "Rate", "number")] }, { k: "new", l: "New revision", cols: [S("item", "Item"), S("qty", "Qty", "number"), S("rate", "Rate", "number")] }],
    run: (p, t) => T.revisionDiff(t.old, t.new) },
  { id: "rfq", icon: "✉️", title: "Trade RFQ Splitter", blurb: "Group BOQ items by trade and get a ready-to-send request for each.",
    params: [S("project", "Project name"), S("replyBy", "Reply by", "date")],
    tables: [{ k: "rows", l: "BOQ items", cols: [S("item", "Item"), S("qty", "Qty", "number"), S("unit", "Unit"), S("rate", "Rate", "number"), S("trade", "Trade")] }],
    run: (p, t) => T.rfqSplit(p, t.rows) },
  { id: "sched", icon: "🗓", title: "Schedule & Critical Path", blurb: "Find the critical path and the weekly cost from your task list.",
    params: [S("startDate", "Start date", "date", { def: today() })],
    tables: [{ k: "rows", l: "Tasks (predecessors: IDs separated by commas)", cols: [S("id", "ID"), S("name", "Task name"), S("duration", "Days", "number"), S("preds", "Predecessors"), S("cost", "Cost", "number")] }],
    run: (p, t) => T.schedule(p, t.rows) },
  { id: "guard", icon: "🛡", title: "Design-to-Budget Guardrail", blurb: "Catch design changes that push cost past budget.",
    params: [S("contingencyPct", "Contingency %", "number", { def: 5 })],
    tables: [{ k: "rows", l: "Budget lines", cols: [S("item", "Item"), S("budget", "Budget", "number"), S("current", "Current design cost", "number")] }],
    run: (p, t) => T.guardrail(p, t.rows) },
  { id: "escrow", icon: "🏁", title: "Milestone Payment Tracker", blurb: "Track which milestones are approved and paid. Tracking only, no money is held.",
    params: [S("contractValue", "Contract value", "number"), S("retentionPct", "Retention %", "number", { def: 5 })],
    tables: [{ k: "rows", l: "Milestones", cols: [S("name", "Milestone"), S("pct", "% of contract", "number"), S("status", "Status", "select", { opts: ["pending", "submitted", "approved", "released"] })] }],
    run: (p, t) => T.milestones(p, t.rows) },
  { id: "bulk", icon: "📦", title: "Bulk Buying & Price Lock", blurb: "Combine material demand across projects to reach supplier bulk prices.",
    tables: [{ k: "rows", l: "Material lines", cols: [S("material", "Material"), S("unit", "Unit"), S("project", "Project"), S("qty", "Qty", "number"), S("listPrice", "Normal price", "number"), S("breakQty", "Bulk from qty", "number"), S("breakPrice", "Bulk price", "number")] }],
    run: (p, t) => T.bulk(t.rows) },
  { id: "hand", icon: "🏢", title: "Handover Asset Register", blurb: "Warranty end dates and next service dates for every installed asset.",
    params: [S("asAtDate", "Today", "date", { def: today() })],
    tables: [{ k: "rows", l: "Assets", cols: [S("asset", "Asset"), S("location", "Location"), S("supplier", "Supplier"), S("installDate", "Install date", "date"), S("warrantyMonths", "Warranty (months)", "number"), S("serviceMonths", "Service every (months)", "number")] }],
    run: (p, t) => T.handover(p, t.rows) },
  { id: "ve", ai: true, icon: "💡", title: "Value Engineering", blurb: "AI suggests cheaper alternatives for your biggest items. Review before use.",
    inputs: [S("text", "Paste your BOQ items with costs", "area"), S("goal", "Target saving % (optional)", "number")],
    prompt: (v) => `You are a senior quantity surveyor doing value engineering. Suggest cost savings for these items without reducing safety or code compliance. Target saving: ${v.goal || "as high as safely possible"}%.\nItems:\n${v.text}\nReturn ONLY JSON: {"sections":[{"title":"Idea name","items":["what to change","estimated saving","risk or check needed"]}]}` },
  { id: "ms", ai: true, icon: "📝", title: "Method Statement Writer", blurb: "Draft a method statement for a site activity. A competent person must review it.",
    inputs: [S("text", "Describe the activity, location and conditions", "area")],
    prompt: (v) => `Write a construction method statement draft for: ${v.text}\nReturn ONLY JSON: {"sections":[{"title":"Section name","items":["point","point"]}]} using sections: Scope, Resources, Sequence of work, Hazards and controls, Quality checks, Emergency arrangements.` },
  { id: "audit", ai: true, icon: "🔎", title: "Tender Document Auditor", blurb: "Paste specs, BOQ notes or drawing notes. AI flags gaps and conflicts.",
    inputs: [S("text", "Paste tender text (specification, BOQ notes, drawing notes)", "area")],
    prompt: (v) => `You are auditing tender documents for a contractor. Find missing items, conflicts between documents, unclear scope and risky clauses in this text. Quote the words you rely on.\n${v.text}\nReturn ONLY JSON: {"sections":[{"title":"Missing items"},{"title":"Conflicts"},{"title":"Unclear scope"},{"title":"Risky clauses"}]} where each section has an "items" array of strings.` },
  { id: "forensic", ai: true, icon: "⚖", title: "Delay & Claims Narrative", blurb: "Turn site events into a structured delay claim narrative. Get legal review.",
    inputs: [S("text", "List the events with dates, causes and effects", "area")],
    prompt: (v) => `Prepare a structured delay and disruption claim narrative from these events. Do not invent facts or dates.\n${v.text}\nReturn ONLY JSON: {"sections":[{"title":"Section name","items":["point"]}]} with sections: Summary of events, Cause and responsibility, Effect on programme, Cost effect, Notices and records still needed.` },
];

const inS = { width: "100%", boxSizing: "border-box", padding: "9px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.15)", background: "rgba(0,0,0,0.35)", color: "#fff", fontSize: 13, fontFamily: "inherit" };
const lab = { display: "block", color: "rgba(255,255,255,0.55)", fontSize: 10, fontWeight: 700 };
const box = { padding: "10px 12px", borderRadius: 11, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" };
const fmtv = (v) => (typeof v === "number" ? v.toLocaleString(undefined, { maximumFractionDigits: 2 }) : v);
const load = (id) => { try { return JSON.parse(localStorage.getItem("FE_tool_" + id) || "null"); } catch { return null; } };
const save = (id, v) => { try { localStorage.setItem("FE_tool_" + id, JSON.stringify(v)); } catch {} };
const blank = (cols) => Object.fromEntries(cols.map((c) => [c.k, c.opts ? c.opts[0] : ""]));

function Field({ f, v, on }) {
  if (f.t === "select") return <select value={v} onChange={(e) => on(e.target.value)} style={{ ...inS, marginTop: 3 }}>{f.opts.map((o) => <option key={o}>{o}</option>)}</select>;
  if (f.t === "area") return <textarea value={v} onChange={(e) => on(e.target.value)} rows={8} style={{ ...inS, marginTop: 3, resize: "vertical" }} />;
  return <input type={f.t === "number" ? "text" : f.t} inputMode={f.t === "number" ? "decimal" : undefined} value={v} onChange={(e) => on(e.target.value)} style={{ ...inS, marginTop: 3 }} />;
}

function ResultTable({ t }) {
  return (<div style={{ overflowX: "auto", marginBottom: 10 }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, color: "rgba(255,255,255,0.85)" }}>
    <thead><tr style={{ color: "rgba(255,255,255,0.4)", textAlign: "left" }}>{t.cols.map((c) => <th key={c} style={{ padding: "4px 6px 4px 0" }}>{c}</th>)}</tr></thead>
    <tbody>{t.rows.map((r, i) => <tr key={i} style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>{r.map((c, j) => <td key={j} style={{ padding: "5px 6px 5px 0" }}>{fmtv(c)}</td>)}</tr>)}</tbody></table></div>);
}

export function ToolRunner({ tool, onBack, askAI, prefill }) {
  const saved = load(tool.id);
  const pf = prefill && prefill.ready > 0 ? prefill : null;
  const [p, setP] = useState(() => ({ ...Object.fromEntries((tool.params || []).map((f) => [f.k, f.def ?? ""])), ...(saved?.p || {}), ...(pf?.p || {}) }));
  const [tb, setTb] = useState(() => Object.fromEntries((tool.tables || []).map((t) => [t.k, pf?.tb?.[t.k]?.length ? pf.tb[t.k] : saved?.tb?.[t.k]?.length ? saved.tb[t.k] : [blank(t.cols)]])));
  const [iv, setIv] = useState(() => ({ text: "", goal: "", ...(saved?.iv || {}), ...(pf?.iv || {}) }));
  const [res, setRes] = useState(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const run = async () => {
    setMsg("");
    if (tool.ai) {
      if (!String(iv.text).trim()) { setRes({ ok: false, errors: ["Please enter some text first."] }); return; }
      save(tool.id, { iv }); setBusy(true); setRes(null);
      try { const d = await askAI(tool.prompt(iv), 1500); const secs = Array.isArray(d?.sections) ? d.sections : []; setRes(secs.length ? { ok: true, ai: secs } : { ok: false, errors: ["The AI did not return a usable answer. Please try again."] }); }
      catch (e) { setRes({ ok: false, errors: ["Could not reach the AI right now. Please try again in a moment."] }); }
      setBusy(false); return;
    }
    save(tool.id, { p, tb });
    try { setRes(tool.run(p, tb)); } catch (e) { setRes({ ok: false, errors: ["Something in the numbers could not be read. Check your entries."] }); }
  };
  const copy = (txt) => { try { navigator.clipboard.writeText(txt).then(() => setMsg("Copied")); } catch { setMsg("Copy not available"); } };
  const toText = () => res?.ai ? res.ai.map((s) => s.title + "\n" + (s.items || []).map((i) => "- " + i).join("\n")).join("\n\n") : (res?.summary || []).map((r) => r[0] + ": " + fmtv(r[1])).join("\n") + "\n" + (res?.notes || []).join("\n");
  const sc = { OK: "#10b981", WARNING: "#fbbf24", CRITICAL: "#ef4444" };
  return (
    <div>
      <button onClick={onBack} style={{ background: "none", border: "none", color: "#10b981", fontSize: 12, fontWeight: 700, cursor: "pointer", padding: "0 0 10px" }}>← Tools</button>
      <h3 style={{ color: "#fff", fontSize: 16, margin: "0 0 4px" }}>{tool.icon} {tool.title}</h3>
      <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 11, margin: "0 0 12px", lineHeight: 1.5 }}>{tool.blurb} Your entries are saved on this device.</p>
      {pf && <div style={{ ...box, borderColor: "rgba(16,185,129,0.4)", color: "#34d399", fontSize: 11, marginBottom: 10 }}>✨ Filled from your estimate. {pf.note}</div>}
      {!pf && prefill?.note && <div style={{ ...box, color: "rgba(255,255,255,0.55)", fontSize: 11, marginBottom: 10 }}>{prefill.note}</div>}
      {tool.ai ? tool.inputs.map((f) => <label key={f.k} style={{ ...lab, marginBottom: 8 }}>{f.l}<Field f={f} v={iv[f.k] ?? ""} on={(x) => setIv((o) => ({ ...o, [f.k]: x }))} /></label>) : <>
        {tool.params && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>{tool.params.map((f) => <label key={f.k} style={lab}>{f.l}<Field f={f} v={p[f.k]} on={(x) => setP((o) => ({ ...o, [f.k]: x }))} /></label>)}</div>}
        {(tool.tables || []).map((t) => (<div key={t.k} style={{ marginBottom: 10 }}>
          <div style={{ color: "rgba(255,255,255,0.7)", fontSize: 11, fontWeight: 800, margin: "4px 0 6px" }}>{t.l}</div>
          {tb[t.k].map((row, ri) => (<div key={ri} style={{ ...box, marginBottom: 6 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>{t.cols.map((c) => <label key={c.k} style={lab}>{c.l}<Field f={c} v={row[c.k]} on={(x) => setTb((o) => ({ ...o, [t.k]: o[t.k].map((r, i) => (i === ri ? { ...r, [c.k]: x } : r)) }))} /></label>)}</div>
            {tb[t.k].length > 1 && <button onClick={() => setTb((o) => ({ ...o, [t.k]: o[t.k].filter((_, i) => i !== ri) }))} style={{ marginTop: 6, background: "none", border: "none", color: "#f87171", fontSize: 11, cursor: "pointer" }}>Remove row</button>}
          </div>))}
          <button onClick={() => setTb((o) => ({ ...o, [t.k]: [...o[t.k], blank(t.cols)] }))} style={{ padding: "8px 12px", borderRadius: 8, border: "1px dashed rgba(255,255,255,0.25)", background: "transparent", color: "rgba(255,255,255,0.7)", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>+ Add row</button>
        </div>))}</>}
      <button onClick={run} disabled={busy} style={{ width: "100%", padding: 13, borderRadius: 11, border: "none", background: "linear-gradient(135deg,#10b981,#059669)", color: "#000", fontWeight: 900, fontSize: 13, cursor: "pointer", margin: "6px 0 14px", opacity: busy ? 0.6 : 1 }}>{busy ? "Working…" : tool.ai ? "Generate" : "Calculate"}</button>
      {res && !res.ok && <div style={{ ...box, borderColor: "rgba(239,68,68,0.4)", color: "#f87171", fontSize: 12 }}>{res.errors.map((e, i) => <div key={i}>• {e}</div>)}</div>}
      {res?.ok && (<div>
        {res.status && <div style={{ ...box, borderColor: sc[res.status], color: sc[res.status], fontWeight: 800, fontSize: 13, marginBottom: 8 }}>{res.status === "OK" ? "✅ On track" : res.status === "WARNING" ? "⚠️ Needs attention" : "🚨 Critical"}</div>}
        {res.ai && <div style={{ ...box, borderColor: "rgba(251,191,36,0.35)", color: "#fbbf24", fontSize: 11, marginBottom: 8 }}>AI draft. A qualified person must check it before it is used.</div>}
        {res.summary && <div style={{ ...box, marginBottom: 8 }}>{res.summary.map(([l, v]) => <div key={l} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "3px 0", fontSize: 12, color: "rgba(255,255,255,0.75)" }}><span>{l}</span><b style={{ color: "#fff" }}>{fmtv(v)}</b></div>)}</div>}
        {res.table && <ResultTable t={res.table} />}
        {res.table2 && <><div style={{ color: "rgba(255,255,255,0.6)", fontSize: 11, margin: "4px 0" }}>Weekly cost</div><ResultTable t={res.table2} /></>}
        {res.ai && res.ai.map((s, i) => <div key={i} style={{ ...box, marginBottom: 8 }}><b style={{ color: "#10b981", fontSize: 12 }}>{s.title}</b>{(s.items || []).map((it, j) => <div key={j} style={{ color: "rgba(255,255,255,0.8)", fontSize: 12, marginTop: 4, lineHeight: 1.5 }}>• {String(it)}</div>)}</div>)}
        {res.texts && res.texts.map((x) => <div key={x.title} style={{ ...box, marginBottom: 8 }}><b style={{ color: "#fff", fontSize: 12 }}>{x.title}</b><pre style={{ whiteSpace: "pre-wrap", color: "rgba(255,255,255,0.75)", fontSize: 11, fontFamily: "inherit", margin: "6px 0" }}>{x.text}</pre><button onClick={() => copy(x.text)} style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.2)", background: "transparent", color: "#fff", fontSize: 11, cursor: "pointer" }}>Copy request</button></div>)}
        {(res.notes || []).map((n, i) => <div key={i} style={{ ...box, color: "#fbbf24", fontSize: 11, marginBottom: 6 }}>⚠️ {n}</div>)}
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <button onClick={() => copy(toText())} style={{ padding: "9px 14px", borderRadius: 9, border: "1px solid rgba(255,255,255,0.2)", background: "transparent", color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Copy summary</button>
          {res.csv && <button onClick={() => copy(res.csv)} style={{ padding: "9px 14px", borderRadius: 9, border: "1px solid rgba(255,255,255,0.2)", background: "transparent", color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Copy as CSV</button>}
          <span style={{ color: "#10b981", fontSize: 11, alignSelf: "center" }}>{msg}</span>
        </div>
      </div>)}
    </div>
  );
}

export function ProjectJourney({ ctx, askAI, renderCash }) {
  const [open, setOpen] = useState(null);
  const byId = Object.fromEntries(TOOLS.map((t) => [t.id, t]));
  byId.cash = { id: "cash", icon: "💰", title: "90-Day Cash-Flow Predictor", blurb: "Know if you will run out of cash before the client pays." };
  const pre = (id) => prefillFor(id, ctx);
  const items = (ctx.lineItems || []);
  const direct = items.reduce((a, i) => a + (Number(i.qty) || 0) * ((Number(i.materialCost) || 0) + (Number(i.laborCost) || 0)), 0);
  const bid = Number(ctx.bidPrice) > 0 ? Number(ctx.bidPrice) : direct;
  const margin = bid > 0 ? Math.round((bid - direct) / bid * 1000) / 10 : 0;
  const nx = nextStep(ctx);
  if (open) {
    const pf = pre(open);
    return open === "cash" ? renderCash(() => setOpen(null), pf) : <ToolRunner key={open} tool={byId[open]} onBack={() => setOpen(null)} askAI={askAI} prefill={pf} />;
  }
  return (
    <div>
      <h3 style={{ color: "#fff", fontSize: 16, margin: "0 0 4px" }}>Your project, step by step</h3>
      <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 11, margin: "0 0 12px", lineHeight: 1.5 }}>Every tool below starts with numbers from this estimate, so you do not retype anything.</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginBottom: 10 }}>
        {[["Bid price", bid], ["Direct cost", direct], ["Margin %", margin]].map(([l, v]) => <div key={l} style={{ ...box, textAlign: "center" }}><div style={{ color: "rgba(255,255,255,0.45)", fontSize: 9 }}>{l}</div><b style={{ color: "#fff", fontSize: 13 }}>{fmtv(Math.round(v * 100) / 100)}</b></div>)}
      </div>
      <button onClick={() => setOpen(nx.id)} style={{ width: "100%", textAlign: "left", padding: "12px 14px", borderRadius: 12, border: "1px solid rgba(251,191,36,0.4)", background: "rgba(251,191,36,0.08)", color: "#fbbf24", fontSize: 12, fontWeight: 700, cursor: "pointer", marginBottom: 14, fontFamily: "inherit" }}>👉 Suggested next step: {nx.text}</button>
      {STAGES.map((st, si) => (<div key={st.title} style={{ display: "flex", gap: 10, marginBottom: 6 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}><div style={{ width: 24, height: 24, borderRadius: 12, background: "#10b981", color: "#000", fontWeight: 900, fontSize: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>{si + 1}</div>{si < STAGES.length - 1 && <div style={{ flex: 1, width: 2, background: "rgba(16,185,129,0.3)", marginTop: 2 }} />}</div>
        <div style={{ flex: 1, minWidth: 0, paddingBottom: 10 }}>
          <div style={{ color: "#fff", fontSize: 13, fontWeight: 800 }}>{st.title}</div>
          <div style={{ color: "rgba(255,255,255,0.4)", fontSize: 10, marginBottom: 6 }}>{st.hint}</div>
          {st.tools.map((id) => { const t = byId[id], r = pre(id), ok = r.ready > 0; return (
            <button key={id} onClick={() => setOpen(id)} style={{ width: "100%", textAlign: "left", padding: "10px 12px", borderRadius: 10, border: `1px solid ${ok ? "rgba(16,185,129,0.35)" : "rgba(255,255,255,0.1)"}`, background: ok ? "rgba(16,185,129,0.06)" : "rgba(255,255,255,0.03)", color: "#fff", cursor: "pointer", marginBottom: 5, fontFamily: "inherit" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}><b style={{ fontSize: 12 }}>{t.icon} {t.title}</b><span style={{ fontSize: 9, fontWeight: 800, color: ok ? "#34d399" : "rgba(255,255,255,0.4)", flexShrink: 0 }}>{ok ? "FILLED" : "YOUR INPUT"}</span></div>
              <div style={{ color: "rgba(255,255,255,0.5)", fontSize: 10, marginTop: 2 }}>{t.blurb}</div>
            </button>); })}
        </div>
      </div>))}
    </div>
  );
}
