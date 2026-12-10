#!/usr/bin/env node
// workflow-kit — scripts/probe-compactions.mjs. READ-ONLY probe of the desktop app's auto compactions (v2.52.0 KIT-CONTEXT-ALARM).
// Scans every ~/.claude/projects/*/*.jsonl for `compact_boundary` records and prints NUMBERS ONLY — never transcript text.
// Rerun: node scripts/probe-compactions.mjs      Receipt and reading: docs/CONTEXT_ALARM_PROBE.md
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";

const root = path.join(os.homedir(), ".claude", "projects");
const ctx = (u) => (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
const rows = [];       // compactions
const gaps = [];       // idle gaps >= 30 min between consecutive main assistant records
let files = 0;
for (const d of readdirSync(root)) {
  const dir = path.join(root, d);
  let ents; try { ents = readdirSync(dir); } catch { continue; }
  for (const f of ents) {
    if (!f.endsWith(".jsonl")) continue;
    const file = path.join(dir, f);
    let text; try { text = readFileSync(file, "utf8"); } catch { continue; }
    files++;
    let prev = null;        // { t, tokens, model }
    let pendingCompact = [];
    for (const line of text.split("\n")) {
      if (!line) continue;
      let o; try { o = JSON.parse(line); } catch { continue; }
      if (o.type === "system" && o.subtype === "compact_boundary") {
        const m = o.compactMetadata || {};
        pendingCompact.push({ trigger: m.trigger, pre: m.preTokens, post: m.postTokens, t: Date.parse(o.timestamp), prev, file: f });
        continue;
      }
      if (o.type === "assistant" && !o.isSidechain && o.message && o.message.usage && o.message.model && o.message.model !== "<synthetic>") {
        const t = Date.parse(o.timestamp);
        const tokens = ctx(o.message.usage);
        if (prev) {
          const idle = (t - prev.t) / 60000;
          const compacted = pendingCompact.length > 0;
          if (idle >= 30) gaps.push({ idle, prevTokens: prev.tokens, model: prev.model, compacted, file: f });
        }
        for (const c of pendingCompact) rows.push({ ...c, idle: c.prev ? (c.t - c.prev.t) / 60000 : null, model: c.prev ? c.prev.model : null });
        pendingCompact = [];
        prev = { t, tokens, model: o.message.model };
      }
    }
    for (const c of pendingCompact) rows.push({ ...c, idle: c.prev ? (c.t - c.prev.t) / 60000 : null, model: c.prev ? c.prev.model : null });
  }
}
const auto = rows.filter((r) => r.trigger === "auto");
const manual = rows.filter((r) => r.trigger !== "auto");
console.log(`files scanned ${files}; compact_boundary records ${rows.length} (auto ${auto.length}, other ${manual.length})`);
const byModel = {};
for (const r of auto) (byModel[r.model || "?"] ||= []).push(r);
for (const [m, rs] of Object.entries(byModel)) {
  const pre = rs.map((r) => r.pre).sort((a, b) => a - b);
  console.log(`auto ${m}: n=${rs.length} min=${pre[0]} p25=${pre[Math.floor(pre.length / 4)]} median=${pre[Math.floor(pre.length / 2)]} max=${pre[pre.length - 1]}`);
}
const idleBucket = (x) => (x == null ? "none" : x < 5 ? "<5m" : x < 30 ? "5-30m" : x < 60 ? "30-60m" : x < 120 ? "60-120m" : ">=120m");
const hist = {};
for (const r of auto) { const b = idleBucket(r.idle); hist[b] = (hist[b] || 0) + 1; }
console.log("auto compactions by idle gap since previous main assistant record:", JSON.stringify(hist));
const preBy = {};
for (const r of auto) { const b = idleBucket(r.idle); (preBy[b] ||= []).push(r.pre); }
for (const [b, a] of Object.entries(preBy)) { a.sort((x, y) => x - y); console.log(`  idle ${b}: n=${a.length} preTokens min=${a[0]} median=${a[Math.floor(a.length / 2)]} max=${a[a.length - 1]}`); }
// counter-examples: gaps >=60m where previous context was large and NO compaction followed
for (const lo of [60]) for (const big of [100000, 200000, 300000]) {
  const g = gaps.filter((x) => x.idle >= lo && x.prevTokens >= big);
  const yes = g.filter((x) => x.compacted).length;
  console.log(`gaps >=${lo}m with prev context >=${big}: n=${g.length}, compacted ${yes}, NOT compacted ${g.length - yes}`);
}
const g60 = gaps.filter((x) => x.idle >= 60);
const sizeB = (t) => (t < 50000 ? "<50k" : t < 100000 ? "50-100k" : t < 200000 ? "100-200k" : t < 400000 ? "200-400k" : ">=400k");
const tab = {};
for (const x of g60) { const b = sizeB(x.prevTokens); (tab[b] ||= { n: 0, c: 0 }); tab[b].n++; if (x.compacted) tab[b].c++; }
console.log("gaps >=60m by prev context size:", JSON.stringify(tab));
const tab2 = {};
for (const x of gaps) { const b = (x.idle < 60 ? "30-60m" : "60m+") + " " + sizeB(x.prevTokens); (tab2[b] ||= { n: 0, c: 0 }); tab2[b].n++; if (x.compacted) tab2[b].c++; }
console.log("gaps>=30m by idle+size:", JSON.stringify(tab2));
// auto compactions with small idle: what size
const fast = auto.filter((r) => r.idle != null && r.idle < 30);
console.log(`auto compactions with idle <30m: n=${fast.length}, preTokens`, JSON.stringify(fast.map((r) => r.pre).sort((a, b) => a - b)));
const lowAll = auto.map((r) => r.pre).sort((a, b) => a - b);
console.log("lowest 10 auto preTokens:", JSON.stringify(lowAll.slice(0, 10)));
console.log("manual/other triggers:", JSON.stringify(manual.map((r) => [r.trigger, r.pre])));

// --- resumes after 60+ idle minutes with 200k+ prior context: how many compacted, by month / idle length / size ---
{
const root2 = path.join(os.homedir(), ".claude", "projects");
const ctx = (u) => (u.input_tokens||0)+(u.cache_creation_input_tokens||0)+(u.cache_read_input_tokens||0);
const out = [];
for (const d of readdirSync(root2)) { const dir = path.join(root2,d); let ents; try{ents=readdirSync(dir)}catch{continue}
 for (const f of ents) { if(!f.endsWith(".jsonl")) continue; let text; try{text=readFileSync(path.join(dir,f),"utf8")}catch{continue}
  let prev=null, pend=false, ep="?";
  for (const line of text.split("\n")) { if(!line) continue; let o; try{o=JSON.parse(line)}catch{continue}
   if (o.entrypoint) ep=o.entrypoint;
   if (o.type==="system"&&o.subtype==="compact_boundary"){ pend=true; continue }
   if (o.type==="assistant"&&!o.isSidechain&&o.message?.usage&&o.message.model&&o.message.model!=="<synthetic>"){
     const t=Date.parse(o.timestamp), tok=ctx(o.message.usage);
     if(prev){ const idle=(t-prev.t)/60000; if(idle>=60&&prev.tok>=200000) out.push({idle,tok:prev.tok,c:pend,ep,month:o.timestamp.slice(0,7),ver:o.version}); }
     pend=false; prev={t,tok};
   }}}}
const agg=(key)=>{const m={}; for(const x of out){const k=key(x); (m[k]||={n:0,c:0}).n++; if(x.c)m[k].c++;} return m};
console.log("by entrypoint",JSON.stringify(agg(x=>x.ep)));
console.log("by month",JSON.stringify(agg(x=>x.month)));
console.log("by idle",JSON.stringify(agg(x=>x.idle<90?"60-90":x.idle<120?"90-120":x.idle<240?"2-4h":x.idle<720?"4-12h":"12h+")));
console.log("by size",JSON.stringify(agg(x=>x.tok<250000?"200-250":x.tok<300000?"250-300":x.tok<400000?"300-400":x.tok<600000?"400-600":"600k+")));

}
// --- unit check: the sensor's measure vs the app's preTokens. The sensor measures the newest MAIN assistant record
// that is not a zero-usage <synthetic> one (input + cache_creation + cache_read), exactly as hooks/sensor-context-pressure.mjs does.
// SIGNED: shortfall = (preTokens - sensor) / preTokens; a positive number means the sensor read LOWER than the app counted.
{
  const root3 = path.join(os.homedir(), ".claude", "projects"); const ctx3 = (u) => (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  const rows = []; let sessionStartAfter = 0, compactionsWithHook = 0;
  for (const p of readdirSync(root3)) { let es; try { es = readdirSync(path.join(root3, p)); } catch { continue; }
    for (const f of es) { if (!f.endsWith(".jsonl")) continue; let t; try { t = readFileSync(path.join(root3, p, f), "utf8"); } catch { continue; }
      if (!t.includes("compact_boundary")) continue; const isSS = (l) => { if (!l.includes('"hookEvent":"SessionStart"')) return false; try { const x = JSON.parse(l); return x.type === "attachment" && x.attachment?.hookEvent === "SessionStart"; } catch { return false; } };
      const L = t.split("\n"); const hasHook = L.some(isSS); let prev = null;
      L.forEach((l, i) => { if (!l) return; let o; try { o = JSON.parse(l); } catch { return; }
        if (o.type === "system" && o.subtype === "compact_boundary" && o.compactMetadata?.preTokens) {
          if (prev !== null) rows.push({ pre: o.compactMetadata.preTokens, trig: o.compactMetadata.trigger, sh: (o.compactMetadata.preTokens - prev) / o.compactMetadata.preTokens * 100 });
          if (hasHook) { compactionsWithHook++; for (let j = i + 1; j < Math.min(L.length, i + 60); j++) if (isSS(L[j])) { sessionStartAfter++; break; } }
        } else if (o.type === "assistant" && !o.isSidechain && o.message?.usage && o.message.model !== "<synthetic>") prev = ctx3(o.message.usage); }); } }
  const q = (a, x) => a[Math.floor(x * (a.length - 1))].toFixed(2);
  const f2 = (a, x) => (a.length ? a[Math.floor(x * (a.length - 1))].toFixed(2) : "n/a");
  const all = rows.map((r) => r.sh).sort((a, b) => a - b);
  if (!all.length) console.log("unit check: no boundary has a prior main record; nothing to compare");
  else console.log(`unit check, all ${rows.length} boundaries with a prior main record: shortfall% (positive = sensor LOWER) min ${all[0].toFixed(2)} median ${f2(all, 0.5)} p90 ${f2(all, 0.9)} p99 ${f2(all, 0.99)} max ${all[all.length - 1].toFixed(2)}`);
  const near = rows.filter((r) => r.trig === "auto" && r.pre < 400000).map((r) => r.sh).sort((a, b) => a - b);
  console.log(`unit check, auto compactions below 400k (the cohort the 180k line must beat): n=${near.length} shortfall% min ${near.length ? near[0].toFixed(2) : "n/a"} median ${f2(near, 0.5)} p90 ${f2(near, 0.9)} max ${near.length ? near[near.length - 1].toFixed(2) : "n/a"}; sensor higher than the app: ${near.filter((x) => x < 0).length}`);
  const edge = rows.filter((r) => r.pre >= 900000).map((r) => r.sh).sort((a, b) => a - b);
  console.log(`unit check, window-edge compactions (preTokens 900k or more): n=${edge.length} shortfall% median ${f2(edge, 0.5)} max ${edge.length ? edge[edge.length - 1].toFixed(2) : "n/a"} (INFERRED cause: a large user/tool block landed after the last assistant record; not measured)`);
  console.log(`SessionStart hook output record within 60 lines after a compact_boundary: ${sessionStartAfter} of ${compactionsWithHook} compactions in transcripts that carry such a hook`);
}
