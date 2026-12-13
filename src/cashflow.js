// 90-day cash-flow predictor engine. Pure functions, no I/O.
const DAY = 86400000;
export const parseDate = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); if (!m) return null; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCMonth() === +m[2] - 1 ? d : null; };
export const fmtDate = (d) => d.toISOString().slice(0, 10);
export const addDays = (d, n) => new Date(d.getTime() + n * DAY);
export const addMonths = (d, n) => {
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last)));
};
const r2 = (x) => Math.round(x * 100) / 100;
const num = (v) => (typeof v === "number" && isFinite(v) ? v : NaN);

export function validate(i) {
  const e = [];
  const rng = (k, lo, hi) => { const v = num(i[k]); if (isNaN(v) || v < lo || v > hi) e.push(`${k} must be between ${lo} and ${hi}`); };
  rng("contractValue", 1, 1e12); rng("totalCost", 0, 1e12); rng("durationMonths", 1, 60);
  rng("advancePct", 0, 50); rng("retentionPct", 0, 20); rng("retentionAtCompletionPct", 0, 100);
  rng("dlpMonths", 0, 60); rng("paymentTermsDays", 0, 365); rng("extraDelayDays", 0, 365);
  rng("subSharePct", 0, 100); rng("subRetentionPct", 0, 20); rng("openingCash", -1e12, 1e12); rng("bufferCash", 0, 1e12);
  if (!parseDate(i.startDate)) e.push("startDate must be YYYY-MM-DD");
  if (!parseDate(i.asAtDate)) e.push("asAtDate must be YYYY-MM-DD");
  return e;
}

export function buildEvents(i) {
  const start = parseDate(i.startDate), n = Math.round(i.durationMonths);
  const curve = (t) => (i.curve === "s" ? 3 * t * t - 2 * t * t * t : t);
  const delay = i.paymentTermsDays + i.extraDelayDays;
  const ev = [];
  const push = (date, amount, label, kind) => { if (Math.abs(amount) > 1e-9) ev.push({ date: fmtDate(date), amount: r2(amount), label, kind }); };
  const adv = i.contractValue * i.advancePct / 100;
  if (adv > 0) push(addDays(start, 14), adv, "Advance payment", "in");
  const totalCost = i.totalCost, subTotal = totalCost * i.subSharePct / 100, ownTotal = totalCost - subTotal;
  let prevP = 0, advLeft = adv, retHeld = 0, subRetHeld = 0;
  for (let k = 1; k <= n; k++) {
    const p = curve(k / n), share = p - prevP; prevP = p;
    const certDate = addMonths(start, k);
    const gross = i.contractValue * share;
    const ret = gross * i.retentionPct / 100;
    const recov = Math.min(advLeft, adv * share); advLeft -= recov;
    const net = gross - ret - recov; retHeld += ret;
    const recvDate = addDays(certDate, delay);
    push(recvDate, net, `Certificate ${k} received`, "in");
    push(certDate, -ownTotal * share, `Own costs month ${k}`, "out");
    const sub = subTotal * share, sret = sub * i.subRetentionPct / 100; subRetHeld += sret;
    const subDate = i.payWhenPaid ? addDays(recvDate, 7) : certDate;
    push(subDate, -(sub - sret), `Subcontractor payment ${k}`, "out");
  }
  const end = addMonths(start, n);
  const atCompletion = retHeld * i.retentionAtCompletionPct / 100;
  push(addDays(end, delay), atCompletion, "Retention release at completion", "in");
  push(addMonths(end, i.dlpMonths), retHeld - atCompletion, "Retention release after defects period", "in");
  const sa = subRetHeld * i.retentionAtCompletionPct / 100;
  push(end, -sa, "Subcontractor retention release (completion)", "out");
  push(addMonths(end, i.dlpMonths), -(subRetHeld - sa), "Subcontractor retention release (final)", "out");
  return ev.sort((a, b) => a.date.localeCompare(b.date));
}

export function forecast(i) {
  const errors = validate(i);
  if (errors.length) return { ok: false, errors };
  const events = buildEvents(i), asAt = parseDate(i.asAtDate);
  const horizon = fmtDate(addDays(asAt, 90));
  let bal = i.openingCash;
  // events dated before asAt are treated as already reflected in opening cash
  const live = events.filter((e) => e.date >= i.asAtDate && e.date <= horizon);
  const weeks = [];
  let minBal = bal, minDate = i.asAtDate, breach = null;
  for (let w = 0; w < 13; w++) {
    const s = fmtDate(addDays(asAt, w * 7)), eDay = fmtDate(addDays(asAt, w * 7 + 6));
    const lastWeek = w === 12;
    const inW = live.filter((e) => e.date >= s && (lastWeek ? e.date <= horizon : e.date <= eDay));
    const inflow = inW.filter((e) => e.amount > 0).reduce((a, e) => a + e.amount, 0);
    const outflow = inW.filter((e) => e.amount < 0).reduce((a, e) => a + e.amount, 0);
    // track minimum at each event date for accuracy
    for (const e of inW) { bal += e.amount; if (bal < minBal) { minBal = bal; minDate = e.date; } if (breach === null && bal < i.bufferCash) breach = e.date; }
    weeks.push({ weekStart: s, inflow: r2(inflow), outflow: r2(outflow), closing: r2(bal) });
  }
  if (i.openingCash < i.bufferCash && breach === null) breach = i.asAtDate;
  const gap = Math.max(0, i.bufferCash - minBal);
  const status = minBal < 0 ? "CRITICAL" : minBal < i.bufferCash ? "WARNING" : "OK";
  const warnings = [];
  if (status === "CRITICAL") warnings.push(`Cash goes negative around ${minDate}. You need about ${r2(gap).toLocaleString()} of extra funding to stay above your buffer.`);
  else if (status === "WARNING") warnings.push(`Cash drops below your safety buffer around ${minDate}.`);
  if (i.subSharePct > 0 && !i.payWhenPaid && i.paymentTermsDays + i.extraDelayDays > 30) warnings.push("You pay subcontractors before the client pays you. Pay-when-paid terms would reduce the gap.");
  if (i.advancePct === 0) warnings.push("No advance payment assumed, so early months are funded from your own cash.");
  if (i.totalCost > i.contractValue) warnings.push("Total cost is higher than contract value: this job loses money.");
  return { ok: true, status, minBalance: r2(minBal), minDate, breachDate: breach, fundingGap: r2(gap), weeks, events: live, allEvents: events, warnings, closing: r2(bal) };
}

export function scenarios(i) {
  return [0, 30, 60].map((d) => { const f = forecast({ ...i, extraDelayDays: i.extraDelayDays + d }); return { extraDays: d, ok: f.ok, status: f.status, minBalance: f.minBalance, minDate: f.minDate, fundingGap: f.fundingGap }; });
}
export const defaultInputs = () => ({
  contractValue: 1200000, totalCost: 1000000, durationMonths: 12, startDate: new Date().toISOString().slice(0, 10), asAtDate: new Date().toISOString().slice(0, 10),
  curve: "s", advancePct: 10, retentionPct: 5, retentionAtCompletionPct: 50, dlpMonths: 12, paymentTermsDays: 30, extraDelayDays: 0,
  subSharePct: 40, subRetentionPct: 5, payWhenPaid: false, openingCash: 100000, bufferCash: 50000,
});
