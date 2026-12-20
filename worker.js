export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });

    if (url.pathname === "/state" && request.method === "GET") {
      const data = await env.LEAGUE.get("state", "json") || { matches: [], version: 0 };
      const visible = data.matches.filter(m => !m.deletedAt);
      const standings = computeStandings(visible);
      return Response.json({ matches: visible, standings, version: data.version }, { headers: cors });
    }

    if (url.pathname === "/matches" && request.method === "POST") {
      const body = await request.json();
      const { home, away, homeGoals, awayGoals } = body;
      const players = ["ALI", "BADRU", "UMAR"];
      if (!players.includes(home) || !players.includes(away) || home === away) return Response.json({ error: "Invalid players" }, { status: 400, headers: cors });
      if (!Number.isInteger(homeGoals) || !Number.isInteger(awayGoals) || homeGoals < 0 || awayGoals > 99) return Response.json({ error: "Invalid goals" }, { status: 400, headers: cors });

      let data = await env.LEAGUE.get("state", "json") || { matches: [], version: 0 };
      const now = Date.now();
      const dup = data.matches.find(m => !m.deletedAt && m.home === home && m.away === away && m.homeGoals === homeGoals && m.awayGoals === awayGoals && (now - m.createdAt) < 60000);
      if (dup) return Response.json({ error: "Duplicate" }, { status: 409, headers: cors });

      const match = { id: crypto.randomUUID(), home, away, homeGoals, awayGoals, createdBy: body.createdBy || "user", createdAt: now, deletedAt: null, deletedBy: null };
      data.matches.unshift(match);
      data.version++;
      await env.LEAGUE.put("state", JSON.stringify(data));
      return Response.json({ ok: true, version: data.version }, { headers: cors });
    }

    if (url.pathname.startsWith("/matches/") && url.pathname.endsWith("/delete") && request.method === "POST") {
      const id = url.pathname.split("/")[2];
      const body = await request.json().catch(() => ({}));
      let data = await env.LEAGUE.get("state", "json") || { matches: [], version: 0 };
      const match = data.matches.find(m => m.id === id);
      if (!match) return Response.json({ error: "Not found" }, { status: 404, headers: cors });
      match.deletedAt = Date.now();
      match.deletedBy = body.deletedBy || "user";
      data.version++;
      await env.LEAGUE.put("state", JSON.stringify(data));
      return Response.json({ ok: true }, { headers: cors });
    }

    return new Response(FRONTEND, { headers: { "Content-Type": "text/html" } });
  }
};

function computeStandings(matches) {
  const players = ["ALI", "BADRU", "UMAR"];
  const stats = {};
  players.forEach(p => stats[p] = { name: p, mp: 0, w: 0, l: 0, gf: 0, ga: 0, pts: 0 });
  matches.forEach(m => {
    if (m.deletedAt) return;
    const homeWin = m.homeGoals > m.awayGoals;
    const winner = homeWin ? m.home : m.away;
    const loser = homeWin ? m.away : m.home;
    stats[m.home].mp++; stats[m.away].mp++;
    stats[m.home].gf += m.homeGoals; stats[m.home].ga += m.awayGoals;
    stats[m.away].gf += m.awayGoals; stats[m.away].ga += m.homeGoals;
    stats[winner].w++; stats[winner].pts += 3;
    stats[loser].l++;
  });
  return players.map(p => ({ ...stats[p], gd: stats[p].gf - stats[p].ga })).sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf);
}

const FRONTEND = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>ALI vs BADRU vs UMAR · League</title>
<style>
  :root { --bg:#0f1419; --card:#1a2332; --text:#e7ecf3; --muted:#8b9bb4; --gold:#f5c518; --ali:#3b82f6; --badru:#ef4444; --umar:#22c55e; --border:#2d3a4f; }
  .light { --bg:#f4f7fb; --card:#fff; --text:#1e293b; --muted:#64748b; --border:#e2e8f0; }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family:system-ui,sans-serif; background:var(--bg); color:var(--text); padding:12px; max-width:520px; margin:0 auto; }
  h1 { font-size:1.35rem; text-align:center; margin:8px 0 4px; }
  .sub { text-align:center; color:var(--muted); font-size:0.8rem; margin-bottom:10px; }
  .card { background:var(--card); border-radius:14px; padding:12px; margin-bottom:10px; border:1px solid var(--border); }
  .players { display:flex; gap:6px; margin:6px 0; }
  .player-btn { flex:1; padding:10px; border-radius:10px; border:2px solid transparent; color:#fff; font-weight:600; cursor:pointer; }
  .ali{background:var(--ali)} .badru{background:var(--badru)} .umar{background:var(--umar)}
  .quick { display:flex; flex-wrap:wrap; gap:5px; margin:6px 0; }
  .quick button { padding:5px 8px; border-radius:6px; border:none; background:#334155; color:#fff; cursor:pointer; font-size:0.8rem; }
  input { width:100%; padding:9px; border-radius:8px; border:1px solid var(--border); background:var(--bg); color:var(--text); margin:3px 0; }
  button.main { width:100%; padding:11px; background:var(--gold); color:#111; font-weight:700; border:none; border-radius:10px; cursor:pointer; }
  table { width:100%; border-collapse:collapse; font-size:0.8rem; }
  th,td { padding:6px 3px; text-align:center; }
  .leader { background:rgba(245,197,24,0.12); }
  .match { display:flex; justify-content:space-between; padding:7px 0; border-bottom:1px solid var(--border); font-size:0.85rem; }
  .avatar { width:22px; height:22px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:0.7rem; font-weight:700; color:#fff; margin-right:4px; }
  .topbar { display:flex; justify-content:space-between; margin-bottom:6px; }
  .icon-btn { background:var(--card); border:1px solid var(--border); color:var(--text); padding:5px 8px; border-radius:6px; cursor:pointer; }
</style>
</head>
<body>
<div class="topbar">
  <button class="icon-btn" onclick="document.body.classList.toggle('light')">🌙</button>
  <div style="font-weight:700;">LIVE LEAGUE</div>
  <button class="icon-btn" onclick="load()">↻</button>
</div>
<h1>ALI vs BADRU vs UMAR</h1>
<div class="sub">Win = 3 pts · Loss = 0 pts · No draws</div>
<div style="text-align:center;color:#22c55e;font-size:0.75rem;margin-bottom:8px;" id="status">Loading...</div>

<div class="card">
  <h3>➕ Add Result</h3>
  <div class="players" id="p1btns"></div>
  <div style="text-align:center;font-weight:600;margin:2px 0;">VS</div>
  <div class="players" id="p2btns"></div>
  <div class="quick" id="quick"></div>
  <div style="display:flex;gap:6px;">
    <input type="number" id="g1" placeholder="Goals 1" min="0">
    <input type="number" id="g2" placeholder="Goals 2" min="0">
  </div>
  <button class="main" onclick="save()">SAVE RESULT</button>
</div>

<div class="card">
  <h3>🏆 League Table</h3>
  <table id="table"></table>
</div>

<div class="card">
  <h3>📜 Match History</h3>
  <div id="history"></div>
</div>

<script>
const PLAYERS = ['ALI','BADRU','UMAR'];
const COLORS = {ALI:'#3b82f6',BADRU:'#ef4444',UMAR:'#22c55e'};
let p1 = 'ALI', p2 = 'BADRU';
let state = { matches: [], standings: [], version: 0 };

function init() {
  document.getElementById('p1btns').innerHTML = PLAYERS.map(p => \`<button class="player-btn \${p.toLowerCase()}" onclick="p1='\${p}'">\${p}</button>\`).join('');
  document.getElementById('p2btns').innerHTML = PLAYERS.map(p => \`<button class="player-btn \${p.toLowerCase()}" onclick="p2='\${p}'">\${p}</button>\`).join('');
  const qs = ['1-0','2-0','2-1','3-1','3-2','4-2','5-3','6-4'];
  document.getElementById('quick').innerHTML = qs.map(s => \`<button onclick="quick('\${s}')">\${s}</button>\`).join('');
  load();
  setInterval(load, 8000);
}
function quick(s){ const [a,b]=s.split('-'); document.getElementById('g1').value=a; document.getElementById('g2').value=b; }

async function load() {
  const res = await fetch('/state');
  state = await res.json();
  document.getElementById('status').textContent = 'v' + state.version + ' · ' + state.matches.length + ' matches · Live';
  render();
}

async function save() {
  const homeGoals = +document.getElementById('g1').value;
  const awayGoals = +document.getElementById('g2').value;
  if (isNaN(homeGoals) || isNaN(awayGoals) || p1 === p2) return alert('Invalid');
  const res = await fetch('/matches', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ home: p1, away: p2, homeGoals, awayGoals, createdBy: 'user' })
  });
  if (res.status === 409) alert('Duplicate — wait a minute');
  document.getElementById('g1').value = '';
  document.getElementById('g2').value = '';
  load();
}

async function del(id) {
  if (!confirm('Delete?')) return;
  await fetch('/matches/' + id + '/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({deletedBy:'user'}) });
  load();
}

function render() {
  let html = '<tr><th>#</th><th>Player</th><th>MP</th><th>W</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>PTS</th></tr>';
  state.standings.forEach((p,i) => {
    html += \`<tr class="\${i===0?'leader':''}">
      <td>\${i+1}</td>
      <td><span class="avatar" style="background:\${COLORS[p.name]}">\${p.name[0]}</span>\${p.name}</td>
      <td>\${p.mp}</td><td>\${p.w}</td><td>\${p.l}</td>
      <td>\${p.gf}</td><td>\${p.ga}</td><td>\${p.gd>0?'+':''}\${p.gd}</td>
      <td><b>\${p.pts}</b></td>
    </tr>\`;
  });
  document.getElementById('table').innerHTML = html;

  let hist = '';
  state.matches.forEach(m => {
    hist += \`<div class="match">
      <div>\${m.home} <b>\${m.homeGoals}</b> - <b>\${m.awayGoals}</b> \${m.away}</div>
      <button onclick="del('\${m.id}')" style="background:none;border:none;color:#ef4444;">Delete</button>
    </div>\`;
  });
  document.getElementById('history').innerHTML = hist || 'No matches yet';
}
init();
</script>
</body>
</html>`;