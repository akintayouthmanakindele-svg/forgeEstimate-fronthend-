// Construction business tools: pure, deterministic engines. No I/O.
import { parseDate, fmtDate, addDays, addMonths } from "./cashflow.js";
const N = (v) => { const x = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/,/g, "")); return isFinite(x) ? x : 0; };
const r2 = (x) => Math.round(x * 100) / 100;
const key = (s) => String(s || "").trim().toLowerCase();
const fail = (...errors) => ({ ok: false, errors });
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
const live = (rows, k = "item") => (rows || []).filter((r) => String(r[k] ?? "").trim() !== "");

// #6 Cost-value reconciliation: margin bleed detector
export function cvr(p) {
  const contract = N(p.contractValue), budget = N(p.budgetCost), pct = N(p.pctComplete), actual = N(p.costToDate);
  if (contract <= 0 || budget <= 0) return fail("Contract value and budget cost must be above zero.");
  if (pct < 0 || pct > 100) return fail("Percent complete must be between 0 and 100.");
  const ftcGiven = String(p.forecastToComplete ?? "").trim() !== "";
  const ev = budget * pct / 100, cpi = actual > 0 ? ev / actual : null;
  const eac = ftcGiven ? actual + N(p.forecastToComplete) : cpi ? budget / cpi : budget;
  const budgetMargin = contract - budget, forecastMargin = contract - eac, bleed = eac - budget;
  const status = forecastMargin < 0 ? "CRITICAL" : bleed > 0.25 * budgetMargin ? "WARNING" : "OK";
  const notes = [];
  if (cpi !== null && cpi < 1) notes.push(`You are spending ${r2((1 / cpi - 1) * 100)}% more than the budget allows for the work done.`);
  if (!ftcGiven && cpi === null) notes.push("No cost recorded yet, so the forecast equals your budget.");
  if (status !== "OK") notes.push(`Forecast margin is ${r2(forecastMargin / contract * 100)}% against a planned ${r2(budgetMargin / contract * 100)}%.`);
  return { ok: true, status, summary: [
    ["Earned (budgeted cost of work done)", r2(ev)], ["Cost performance index", cpi === null ? "n/a" : r2(cpi)], ["Forecast final cost", r2(eac)],
    ["Planned margin", r2(budgetMargin)], ["Forecast margin", r2(forecastMargin)], ["Margin bleed", r2(bleed)]], notes, data: { ev, cpi, eac, budgetMargin, forecastMargin, bleed } };
}

// #8 Variation and claims recovery
const INSTR = { written: 0.9, verbal: 0.6, none: 0.35 };
export function claims(p, rows) {
  const items = live(rows, "desc"); if (!items.length) return fail("Add at least one variation.");
  const limit = N(p.noticeLimitDays) || 28; const out = []; const notes = [];
  for (const r of items) {
    const q = N(r.qty), rate = N(r.rate); if (q < 0 || rate < 0) return fail("Quantities and rates cannot be negative.");
    const value = q * rate, ins = INSTR[key(r.instruction)] ?? INSTR.none, late = N(r.noticeDays) > limit;
    const prob = ins * (late ? 0.4 : 1);
    out.push({ desc: r.desc, value: r2(value), probability: r2(prob), expected: r2(value * prob), flag: late ? "Notice may be late" : (INSTR[key(r.instruction)] ? "" : "No instruction") });
  }
  const total = sum(out, (o) => o.value), expected = sum(out, (o) => o.expected);
  const late = out.filter((o) => o.flag === "Notice may be late"), noIns = out.filter((o) => o.flag === "No instruction");
  if (late.length) notes.push(`${late.length} item(s) were notified after ${limit} days and may be time-barred: ${r2(sum(late, (o) => o.value))}.`);
  if (noIns.length) notes.push(`${noIns.length} item(s) have no instruction. Get written confirmation now.`);
  notes.push("Probabilities are planning assumptions: written 90%, verbal 60%, none 35%, reduced to 40% of that if notice was late.");
  return { ok: true, summary: [["Total claimed", r2(total)], ["Risk-weighted recovery", r2(expected)], ["At risk", r2(total - expected)]], table: { cols: ["Item", "Value", "Chance", "Expected", "Flag"], rows: out.map((o) => [o.desc, o.value, o.probability, o.expected, o.flag]) }, notes, data: { total, expected } };
}

// #9 Subcontractor ledger
export function subLedger(rows) {
  const subs = live(rows, "sub"); if (!subs.length) return fail("Add at least one subcontractor.");
  const out = subs.map((s) => {
    const cert = N(s.certified), ret = cert * N(s.retentionPct) / 100, back = N(s.backcharges), paid = N(s.paid);
    const net = cert - ret - back - paid;
    return { sub: s.sub, contract: N(s.contractSum), cert, ret: r2(ret), back, paid, payable: r2(Math.max(0, net)), overpaid: r2(Math.max(0, -net)), over: cert > N(s.contractSum) && N(s.contractSum) > 0 };
  });
  const notes = [];
  out.filter((o) => o.over).forEach((o) => notes.push(`${o.sub}: certified ${o.cert} is above the contract sum ${o.contract}. Check a variation exists.`));
  out.filter((o) => o.overpaid > 0).forEach((o) => notes.push(`${o.sub}: overpaid by ${o.overpaid}. Recover from the next payment.`));
  return { ok: true, summary: [["Payable now", r2(sum(out, (o) => o.payable))], ["Retention held", r2(sum(out, (o) => o.ret))], ["Total certified", r2(sum(out, (o) => o.cert))], ["Overpaid", r2(sum(out, (o) => o.overpaid))]],
    table: { cols: ["Subcontractor", "Certified", "Retention", "Back-charges", "Paid", "Payable now"], rows: out.map((o) => [o.sub, o.cert, o.ret, o.back, o.paid, o.payable]) }, notes };
}

// #10 Site material reconciliation
export function materialRecon(rows) {
  const m = live(rows, "material"); if (!m.length) return fail("Add at least one material.");
  const out = m.map((r) => {
    const boq = N(r.boqQty), del = N(r.delivered), stock = N(r.stockCounted), allow = N(r.allowancePct), cost = N(r.unitCost);
    const used = del - stock, allowed = boq * (1 + allow / 100), excess = Math.max(0, used - allowed);
    return { material: r.material, unit: r.unit, used: r2(used), allowed: r2(allowed), excess: r2(excess), loss: r2(excess * cost), bad: used < 0 };
  });
  const bad = out.filter((o) => o.bad); if (bad.length) return fail(...bad.map((o) => `${o.material}: stock counted is more than delivered.`));
  const notes = out.filter((o) => o.excess > 0).map((o) => `${o.material}: used ${o.used} ${o.unit || ""} against ${o.allowed} allowed. Possible waste or theft.`);
  return { ok: true, summary: [["Total leakage value", r2(sum(out, (o) => o.loss))], ["Materials over allowance", out.filter((o) => o.excess > 0).length]],
    table: { cols: ["Material", "Used", "Allowed", "Excess", "Loss value"], rows: out.map((o) => [o.material, o.used, o.allowed, o.excess, o.loss]) }, notes };
}

// #12 Schedule (critical path) with cost loading
export function schedule(p, rows) {
  const t = live(rows, "id"); if (!t.length) return fail("Add at least one task.");
  const start = parseDate(p.startDate); if (!start) return fail("Start date must be YYYY-MM-DD.");
  const map = new Map();
  for (const r of t) { const id = key(r.id); if (map.has(id)) return fail(`Duplicate task ID: ${r.id}`); const d = N(r.duration); if (d < 0) return fail(`${r.id}: duration cannot be negative.`); map.set(id, { id, name: r.name || r.id, d, cost: N(r.cost), preds: String(r.preds || "").split(/[,\s;]+/).map(key).filter(Boolean) }); }
  for (const x of map.values()) for (const pr of x.preds) { if (!map.has(pr)) return fail(`${x.id}: unknown predecessor "${pr}".`); if (pr === x.id) return fail(`${x.id} depends on itself.`); }
  const order = [], state = new Map();
  const visit = (id, path) => { const s = state.get(id); if (s === 2) return null; if (s === 1) return [...path, id]; state.set(id, 1); for (const pr of map.get(id).preds) { const c = visit(pr, [...path, id]); if (c) return c; } state.set(id, 2); order.push(id); return null; };
  for (const id of map.keys()) { const c = visit(id, []); if (c) return fail("Circular dependency: " + c.join(" → ")); }
  for (const id of order) { const x = map.get(id); x.es = Math.max(0, ...x.preds.map((q) => map.get(q).ef)); x.ef = x.es + x.d; }
  const dur = Math.max(...[...map.values()].map((x) => x.ef));
  for (const x of map.values()) x.succ = [];
  for (const x of map.values()) for (const pr of x.preds) map.get(pr).succ.push(x.id);
  for (const id of [...order].reverse()) { const x = map.get(id); x.lf = x.succ.length ? Math.min(...x.succ.map((s) => map.get(s).ls)) : dur; x.ls = x.lf - x.d; x.float = x.ls - x.es; x.critical = x.float === 0; }
  const weeks = {};
  for (const x of map.values()) { if (!x.cost) continue; if (x.d === 0) { const w = Math.floor(x.es / 7); weeks[w] = (weeks[w] || 0) + x.cost; continue; } for (let day = x.es; day < x.ef; day++) { const w = Math.floor(day / 7); weeks[w] = (weeks[w] || 0) + x.cost / x.d; } }
  const wk = Object.keys(weeks).map(Number).sort((a, b) => a - b).map((w) => [fmtDate(addDays(start, w * 7)), r2(weeks[w])]);
  const tasks = [...map.values()].sort((a, b) => a.es - b.es);
  return { ok: true, summary: [["Project duration (days)", dur], ["Finish date", fmtDate(addDays(start, dur))], ["Critical tasks", tasks.filter((x) => x.critical).length]],
    table: { cols: ["Task", "Start", "Finish", "Float", "Critical"], rows: tasks.map((x) => [x.name, fmtDate(addDays(start, x.es)), fmtDate(addDays(start, x.ef)), x.float, x.critical ? "Yes" : ""]) }, table2: { cols: ["Week of", "Cost"], rows: wk },
    notes: ["Critical tasks have zero float: any delay on them delays the whole project."], data: { dur, tasks } };
}

// #15 Design-to-budget guardrail
export function guardrail(p, rows) {
  const r = live(rows, "item"); if (!r.length) return fail("Add at least one budget line.");
  const out = r.map((x) => { const b = N(x.budget), c = N(x.current), v = c - b; return { item: x.item, b, c, v: r2(v), pct: b > 0 ? r2(v / b * 100) : (c > 0 ? 100 : 0), s: v <= 0 ? "OK" : (b > 0 && v / b > 0.1) || b === 0 ? "OVER" : "WATCH" }; });
  const tb = sum(out, (o) => o.b), tc = sum(out, (o) => o.c), cont = tb * N(p.contingencyPct) / 100, over = Math.max(0, tc - tb);
  const status = over > cont ? "CRITICAL" : over > 0 ? "WARNING" : "OK";
  const notes = []; if (over > 0) notes.push(`Design is ${r2(over)} over budget. ${over <= cont ? "Contingency covers it." : "It exceeds contingency by " + r2(over - cont) + ". Redesign or get approval."}`);
  return { ok: true, status, summary: [["Budget", r2(tb)], ["Current design cost", r2(tc)], ["Variance", r2(tc - tb)], ["Contingency", r2(cont)]], table: { cols: ["Item", "Budget", "Design", "Variance", "%", "Status"], rows: out.map((o) => [o.item, o.b, o.c, o.v, o.pct, o.s]) }, notes };
}

// #16 Milestone payment tracker (record keeping only, no money is held)
const MS = ["pending", "submitted", "approved", "released"];
export function milestones(p, rows) {
  const m = live(rows, "name"); const cv = N(p.contractValue); if (cv <= 0) return fail("Contract value must be above zero.");
  if (!m.length) return fail("Add at least one milestone.");
  const pctSum = sum(m, (x) => N(x.pct)); const bad = m.find((x) => !MS.includes(key(x.status)));
  if (bad) return fail(`${bad.name}: status must be pending, submitted, approved or released.`);
  const amt = (x) => cv * N(x.pct) / 100, by = (s) => sum(m.filter((x) => key(x.status) === s), amt);
  const retHeld = by("released") * N(p.retentionPct) / 100;
  const notes = []; if (Math.abs(pctSum - 100) > 0.001) notes.push(`Milestone percentages add up to ${r2(pctSum)}%, not 100%.`);
  notes.push("This is a tracking sheet only. It does not hold or move any money.");
  return { ok: true, summary: [["Released", r2(by("released") - retHeld)], ["Retention held", r2(retHeld)], ["Approved, awaiting release", r2(by("approved"))], ["Submitted, awaiting approval", r2(by("submitted"))], ["Not yet due", r2(by("pending"))]],
    table: { cols: ["Milestone", "%", "Amount", "Status"], rows: m.map((x) => [x.name, N(x.pct), r2(amt(x)), key(x.status)]) }, notes };
}

// #18 Bulk demand and price-lock
export function bulk(rows) {
  const g = new Map();
  for (const r of live(rows, "material")) { const k = key(r.material) + "|" + key(r.unit); const e = g.get(k) || { material: r.material, unit: r.unit, qty: 0, projects: new Set(), list: 0, bq: 0, bp: 0 };
    e.qty += N(r.qty); if (r.project) e.projects.add(key(r.project)); if (!e.list && N(r.listPrice)) e.list = N(r.listPrice); if (!e.bq && N(r.breakQty) && N(r.breakPrice)) { e.bq = N(r.breakQty); e.bp = N(r.breakPrice); } g.set(k, e); }
  if (!g.size) return fail("Add at least one material line.");
  const out = [...g.values()].map((e) => { const hit = e.bq > 0 && e.qty >= e.bq && e.bp < e.list; const save = hit ? e.qty * (e.list - e.bp) : 0; return { ...e, hit, save: r2(save), short: e.bq > 0 && !hit ? r2(e.bq - e.qty) : 0 }; });
  const notes = out.filter((o) => o.short > 0).map((o) => `${o.material}: order ${o.short} more ${o.unit || ""} to reach the bulk price.`);
  return { ok: true, summary: [["Total saving from bulk pricing", r2(sum(out, (o) => o.save))], ["Materials at bulk price", out.filter((o) => o.hit).length]],
    table: { cols: ["Material", "Combined qty", "Projects", "Bulk price?", "Saving"], rows: out.map((o) => [o.material, r2(o.qty), o.projects.size, o.hit ? "Yes" : "No", o.save]) }, notes };
}

// #19 Handover asset register
export function handover(p, rows) {
  const asAt = parseDate(p.asAtDate); if (!asAt) return fail("Date must be YYYY-MM-DD.");
  const a = live(rows, "asset"); if (!a.length) return fail("Add at least one asset.");
  const asAtS = fmtDate(asAt), soon = fmtDate(addDays(asAt, 90)); const out = [];
  for (const r of a) { const inst = parseDate(r.installDate); if (!inst) return fail(`${r.asset}: install date must be YYYY-MM-DD.`);
    const wEnd = fmtDate(addMonths(inst, Math.round(N(r.warrantyMonths)))), st = wEnd < asAtS ? "Expired" : wEnd <= soon ? "Expiring soon" : "Active";
    let next = ""; const iv = Math.round(N(r.serviceMonths)); if (iv > 0) { let k = 1, d = addMonths(inst, iv); while (fmtDate(d) < asAtS && k < 600) { k++; d = addMonths(inst, iv * k); } next = fmtDate(d); }
    out.push([r.asset, r.location || "", r.supplier || "", wEnd, st, next]); }
  const csv = ["Asset,Location,Supplier,Warranty ends,Warranty,Next service", ...out.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(","))].join("\n");
  const exp = out.filter((r) => r[4] === "Expiring soon");
  return { ok: true, summary: [["Assets", out.length], ["Warranty expiring within 90 days", exp.length], ["Warranty expired", out.filter((r) => r[4] === "Expired").length]], table: { cols: ["Asset", "Location", "Supplier", "Warranty ends", "Warranty", "Next service"], rows: out },
    notes: exp.map((r) => `${r[0]}: warranty ends ${r[3]}. Report defects before then.`), csv };
}

// #4 Bid levelling
export function bidLevel(p, rows) {
  const names = [p.bidderA, p.bidderB, p.bidderC].map((s, i) => String(s || "").trim() || "Bidder " + "ABC"[i]); const ks = ["a", "b", "c"];
  const items = live(rows, "item"); if (!items.length) return fail("Add at least one item.");
  const tot = [0, 0, 0], lev = [0, 0, 0], miss = [[], [], []], low = [[], [], []]; const out = [];
  for (const r of items) { const q = N(r.qty), rates = ks.map((k) => N(r[k])), have = rates.filter((x) => x > 0);
    const med = have.length ? [...have].sort((x, y) => x - y)[Math.floor((have.length - 1) / 2)] : 0;
    rates.forEach((x, i) => { if (x > 0) { tot[i] += x * q; lev[i] += x * q; if (have.length >= 2 && x < 0.75 * med) low[i].push(r.item); } else { miss[i].push(r.item); lev[i] += med * q; } });
    out.push([r.item, ...rates.map((x) => (x > 0 ? r2(x * q) : "MISSING"))]); }
  const best = lev.indexOf(Math.min(...lev)); const notes = [];
  names.forEach((n, i) => { if (miss[i].length) notes.push(`${n} left out ${miss[i].length} item(s): ${miss[i].join(", ")}. Their levelled total adds these at the median of the other bids.`); if (low[i].length) notes.push(`${n} priced ${low[i].join(", ")} more than 25% below the median. Check for an error or omission.`); });
  return { ok: true, summary: names.map((n, i) => [n + " as submitted", r2(tot[i])]).concat(names.map((n, i) => [n + " levelled", r2(lev[i])])).concat([["Best levelled bid", names[best]]]), table: { cols: ["Item", ...names], rows: out }, notes };
}

// #5 Interim payment certificate
export function ipc(p, rows) {
  const r = live(rows, "item"); if (!r.length) return fail("Add at least one work item.");
  let cum = 0, prev = 0;
  for (const x of r) { const a = N(x.amount), c = N(x.curPct), pv = N(x.prevPct); if (c < 0 || c > 100 || pv < 0 || pv > 100) return fail(`${x.item}: percentages must be 0 to 100.`); if (c < pv) return fail(`${x.item}: current % is lower than previous %.`); cum += a * c / 100; prev += a * pv / 100; }
  const mat = N(p.materialsOnSite), vars = N(p.approvedVariations), gross = cum + mat + vars;
  const ret = gross * N(p.retentionPct) / 100, adv = N(p.advanceRecovered), certified = N(p.previouslyCertified);
  const net = gross - ret - adv - certified, tax = Math.max(0, net) * N(p.taxPct) / 100;
  const notes = []; if (net < 0) notes.push("Net is negative: previous certificates are higher than the value now due. Review before issuing.");
  return { ok: true, summary: [["Work done to date", r2(cum)], ["Work done this period", r2(cum - prev)], ["Gross valuation", r2(gross)], ["Retention", r2(-ret)], ["Advance recovered", r2(-adv)], ["Previously certified", r2(-certified)], ["Net amount due", r2(net)], ["Tax on amount due", r2(tax)], ["Total payable", r2(Math.max(0, net) + tax)]], notes, data: { gross, net } };
}

// #2 Revision diff
export function revisionDiff(oldRows, newRows) {
  const idx = (rows) => { const m = new Map(); for (const r of live(rows)) m.set(key(r.item), { item: r.item, q: N(r.qty), rate: N(r.rate) }); return m; };
  const a = idx(oldRows), b = idx(newRows); if (!a.size && !b.size) return fail("Add items to both revisions.");
  const out = []; let added = 0, removed = 0, changed = 0;
  for (const [k, n] of b) { const o = a.get(k); if (!o) { out.push([n.item, "Added", 0, r2(n.q * n.rate)]); added += n.q * n.rate; } else if (o.q !== n.q || o.rate !== n.rate) { const d = n.q * n.rate - o.q * o.rate; out.push([n.item, "Changed", r2(d), r2(n.q * n.rate)]); changed += d; } }
  for (const [k, o] of a) if (!b.has(k)) { out.push([o.item, "Removed", r2(-o.q * o.rate), 0]); removed -= o.q * o.rate; }
  const net = added + removed + changed;
  return { ok: true, summary: [["Added", r2(added)], ["Removed", r2(removed)], ["Changed", r2(changed)], ["Net cost impact", r2(net)]], table: { cols: ["Item", "Change", "Cost impact", "New value"], rows: out }, notes: out.length ? [] : ["The two revisions are identical."] };
}

// #3 Trade RFQ splitter
export function rfqSplit(p, rows) {
  const items = live(rows); if (!items.length) return fail("Add at least one item.");
  const g = new Map(); for (const r of items) { const t = String(r.trade || "").trim() || "Unassigned"; if (!g.has(t)) g.set(t, []); g.get(t).push(r); }
  const packs = [...g.entries()].map(([trade, list]) => ({ trade, list, est: sum(list, (r) => N(r.qty) * N(r.rate)),
    text: `REQUEST FOR QUOTATION: ${trade}\nProject: ${p.project || "(project name)"}\nReply by: ${p.replyBy || "(date)"}\n\nPlease price the following:\n` + list.map((r, i) => `${i + 1}. ${r.item}: ${N(r.qty)} ${r.unit || ""}`).join("\n") + "\n\nState rate, total, lead time and validity of your price." }));
  return { ok: true, summary: [["Trade packages", packs.length], ["Items", items.length], ["Estimated value", r2(sum(packs, (x) => x.est))]], table: { cols: ["Trade", "Items", "Estimate"], rows: packs.map((x) => [x.trade, x.list.length, r2(x.est)]) }, texts: packs.map((x) => ({ title: x.trade, text: x.text })), notes: g.has("Unassigned") ? ["Some items have no trade. Fill the trade column so they go to the right subcontractor."] : [] };
}
