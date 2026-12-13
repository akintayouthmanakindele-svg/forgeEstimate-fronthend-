// Turns an estimate into pre-filled inputs for each tool. Pure functions.
const N = (v) => { const x = Number(v); return isFinite(x) ? x : 0; };
const r2 = (x) => Math.round(x * 100) / 100;
const cost = (i) => N(i.qty) * (N(i.materialCost) + N(i.laborCost));
const rate = (i) => N(i.materialCost) + N(i.laborCost);
const grpKey = (i) => String(i.category || i.phase || "General").trim() || "General";
export function groupCost(items) {
  const m = new Map(); for (const i of items) { const k = grpKey(i); m.set(k, (m.get(k) || 0) + cost(i)); }
  return [...m.entries()].map(([name, total]) => ({ name, total: r2(total) })).filter((g) => g.total > 0);
}
export const STAGES = [
  { title: "Win the tender", hint: "Before you submit your price", tools: ["audit", "bid", "ve", "guard"] },
  { title: "Buy smart", hint: "Before you order anything", tools: ["rfq", "bulk", "sub"] },
  { title: "Build and protect your margin", hint: "While work is on site", tools: ["sched", "recon", "cvr", "diff", "ms"] },
  { title: "Get paid", hint: "Every month until the last payment", tools: ["ipc", "claims", "escrow", "cash", "forensic"] },
  { title: "Hand over", hint: "When the job is finished", tools: ["hand"] },
];
const EQUIP = /pump|generator|\bac\b|air.?con|lift|elevator|hvac|boiler|transformer|panel|chiller|tank|fire|cctv|inverter|solar|fan\b|door|gate/i;

// ctx: { lineItems, baseline, bidPrice, projectName, tradeLabel, today }
export function prefillFor(id, ctx) {
  const items = (ctx.lineItems || []).filter((i) => N(i.qty) > 0 && (i.description || "").trim());
  const base = (ctx.baseline || []).filter((i) => (i.description || "").trim());
  const total = items.reduce((s, i) => s + cost(i), 0);
  if (!items.length || total <= 0) return { ready: 0, note: "Your estimate has no priced items yet." };
  const bid = N(ctx.bidPrice) > 0 ? N(ctx.bidPrice) : total;
  const top = (n) => [...items].sort((a, b) => cost(b) - cost(a)).slice(0, n);
  const out = (p, tb, iv, note, ready) => ({ p, tb, iv, note, ready });
  switch (id) {
    case "cash": return out({ contractValue: r2(bid), totalCost: r2(total) }, null, null, "Contract value and cost taken from your estimate.", 2);
    case "cvr": return out({ contractValue: r2(bid), budgetCost: r2(total) }, null, null, "Contract value and budget taken from your estimate. Add progress and cost to date.", 2);
    case "sub": { const g = groupCost(items); return out({}, { rows: g.map((x) => ({ sub: x.name, contractSum: x.total, certified: "", retentionPct: 5, backcharges: "", paid: "" })) }, null, `One subcontractor line per work group (${g.length}). Rename them and add certified amounts.`, g.length); }
    case "recon": { const m = items.filter((i) => N(i.materialCost) > 0).slice(0, 40); return out({}, { rows: m.map((i) => ({ material: i.description, unit: i.unit || "", boqQty: N(i.qty), delivered: "", stockCounted: "", allowancePct: 5, unitCost: N(i.materialCost) })) }, null, `${m.length} materials loaded with the quantities from your estimate. Add what was delivered and counted.`, m.length); }
    case "bid": { const m = top(30); return out({}, { rows: m.map((i) => ({ item: i.description, qty: N(i.qty), a: "", b: "", c: "" })) }, null, `Your ${m.length} biggest items are loaded. Enter each bidder's rate.`, m.length); }
    case "ipc": { const g = groupCost(items); return out({ previouslyCertified: 0 }, { rows: g.map((x) => ({ item: x.name, amount: x.total, prevPct: 0, curPct: "" })) }, null, `Contract amounts from your estimate (${g.length} work groups). Enter the percent complete.`, g.length); }
    case "diff": { const toRows = (a) => a.map((i) => ({ item: i.description, qty: N(i.qty), rate: r2(rate(i)) })); const changed = JSON.stringify(toRows(base)) !== JSON.stringify(toRows(items)); return out({}, { old: toRows(base), new: toRows(items) }, null, changed ? "Compares the original AI estimate with your edited version." : "No edits yet. Change an item in your estimate and this will show the cost effect.", changed ? items.length : 0); }
    case "rfq": { const m = items.slice(0, 60); return out({}, { rows: m.map((i) => ({ item: i.description, qty: N(i.qty), unit: i.unit || "", rate: r2(rate(i)), trade: grpKey(i) })) }, null, `${m.length} items grouped by work type, ready to split into requests.`, m.length); }
    case "sched": { const g = groupCost(items); const days = 180; const rows = g.map((x, k) => ({ id: "T" + (k + 1), name: x.name, duration: Math.max(3, Math.round(days * x.total / total)), preds: k ? "T" + k : "", cost: x.total })); return out({}, { rows }, null, "A starting plan: one task per work group in order, with time shared by cost. These durations are a suggestion. Change them to your real plan.", rows.length); }
    case "guard": { const bg = new Map(groupCost(base).map((x) => [x.name, x.total])), cg = groupCost(items); const names = [...new Set([...bg.keys(), ...cg.map((x) => x.name)])]; const cm = new Map(cg.map((x) => [x.name, x.total])); return out({ contingencyPct: 5 }, { rows: names.map((n) => ({ item: n, budget: bg.get(n) || 0, current: cm.get(n) || 0 })) }, null, "Budget is your original AI estimate. Current is your edited version.", names.length); }
    case "escrow": return out({ contractValue: r2(bid) }, { rows: [["Mobilisation", 10], ["Foundation", 25], ["Structure", 30], ["Finishes", 25], ["Handover", 10]].map(([name, pct]) => ({ name, pct, status: "pending" })) }, null, "Contract value from your estimate with a common 5-stage split. Change it to match your contract.", 5);
    case "bulk": { const m = items.filter((i) => N(i.materialCost) > 0).slice(0, 40); return out({}, { rows: m.map((i) => ({ material: i.description, unit: i.unit || "", project: ctx.projectName || "This project", qty: N(i.qty), listPrice: N(i.materialCost), breakQty: "", breakPrice: "" })) }, null, `${m.length} materials with quantities. Add your other projects and the supplier's bulk price.`, m.length); }
    case "hand": { const m = items.filter((i) => EQUIP.test(i.description)).slice(0, 40); return out({ asAtDate: ctx.today }, { rows: m.map((i) => ({ asset: i.description, location: "", supplier: "", installDate: "", warrantyMonths: 12, serviceMonths: 6 })) }, null, m.length ? `${m.length} equipment items found. Add install dates.` : "No equipment found in your estimate. Add assets by hand.", m.length); }
    case "ve": { const m = top(15); return out({}, null, { text: m.map((i) => `${i.description}: ${N(i.qty)} ${i.unit || ""} at ${r2(rate(i))} each, total ${r2(cost(i))}`).join("\n"), goal: 10 }, "Your 15 most expensive items are loaded.", m.length); }
    case "ms": { const m = top(6); return out({}, null, { text: `${ctx.tradeLabel || "Construction"} works${ctx.projectName ? " for " + ctx.projectName : ""}. Main activities: ${m.map((i) => i.description).join("; ")}.` }, "Main activities from your estimate are loaded. Add the site conditions.", m.length); }
    case "audit": { const m = items.slice(0, 40); return out({}, null, { text: "BOQ from the estimate:\n" + m.map((i) => `${i.description}: ${N(i.qty)} ${i.unit || ""}`).join("\n") + "\n\nPaste the specification and drawing notes below this line:\n" }, "Your BOQ is loaded. Paste the specification under it so the AI can compare them.", m.length); }
    case "claims": case "forensic": return out({}, null, null, "Starts empty. You enter the site changes and events as they happen.", 0);
    default: return { ready: 0, note: "" };
  }
}
// What to do next, in plain words
export function nextStep(ctx) {
  const edited = JSON.stringify((ctx.lineItems || []).map((i) => [i.description, i.qty, rate(i)])) !== JSON.stringify((ctx.baseline || []).map((i) => [i.description, i.qty, rate(i)]));
  if (edited) return { id: "guard", text: "You edited the estimate. Check what your changes did to the budget." };
  return { id: "rfq", text: "Your estimate is ready. Send requests for quotation to suppliers by trade." };
}
