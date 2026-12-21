// EDT36A: only measured intervals can be deduplicated reliably.
export type ClockSpan = [number, number];
export type ClockRecord = { id: string; date: string; seconds: number; spans?: ClockSpan[]; adjusted?: boolean };
export function clockTotals(rows: ClockRecord[], day?: string) {
  const unique = new Map<string, ClockRecord>();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !Number.isFinite(row.seconds) || row.seconds < 0 || (day && row.date !== day)) continue;
    unique.set(row.id, row);
  }
  const spans: ClockSpan[] = [];
  let separate = 0;
  for (const row of unique.values()) {
    if (row.adjusted || !Array.isArray(row.spans)) { separate += row.seconds; continue; }
    const valid = row.spans.filter(s => Array.isArray(s) && Number.isFinite(s[0]) && Number.isFinite(s[1]) && s[1] > s[0]);
    if (valid.reduce((n,s)=>n+(s[1]-s[0])/1000,0) !== row.seconds) { separate += row.seconds; continue; }
    spans.push(...valid);
  }
  spans.sort((a,b)=>a[0]-b[0]);
  let ms=0, end=0;
  for (const [a,b] of spans) { ms += Math.max(0,b-Math.max(a,end)); end=Math.max(end,b); }
  return { measured: Math.floor(ms/1000), separate };
}
export function readClockTotals(userId: string, day?: string) {
  try { const rows=JSON.parse(localStorage.getItem('decorei:general-clock:v1:'+userId)||'[]'); return clockTotals(Array.isArray(rows)?rows:[],day); } catch { return null; }
}
