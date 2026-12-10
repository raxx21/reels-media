/* Rajesh Content Studio — static site. Data lives in studio/data/*.json in raxx21/reels-media.
   Reading: GitHub API with the owner's token when connected (always fresh), else the site's own copy.
   Writing: GitHub contents API with the owner's token (kept only in this browser). */
(() => {
const REPO = 'raxx21/reels-media', BRANCH = 'main', DIR = 'studio/data';
const FILES = ['jobs', 'series', 'activity', 'presets', 'posts', 'insights', 'inbox'];
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl = u => /^https:\/\//.test(String(u || '')) ? String(u) : '';
const localSrc = u => { u = String(u || ''); if (/^media\/[\w\-./]+$/.test(u) && !u.includes('..')) return u; const m = u.match(/^https:\/\/raw\.githubusercontent\.com\/raxx21\/reels-media\/main\/([\w\-./]+)$/); return m && !m[1].includes('..') ? '../' + m[1] : ''; };
const now = () => new Date().toISOString();
const STAGES = [['idea','Idea'],['script','Script'],['voice','Voice'],['storyboard','Storyboard'],['render','Render'],['review','Review'],['scheduled','Scheduled'],['posted','Done']];
const SCOL = {idea:'#b9b4ad',script:'#e0a34a',voice:'#d9822b',storyboard:'#f26a1b',render:'#c4500d',review:'#8a3fd1',scheduled:'#2a6fdb',posted:'#11905f'};
const NEXT = {idea:'Write the script',script:'Approve the script',voice:'Generate the voiceover',storyboard:'Approve the storyboard',render:'Claude is rendering',review:'Review and schedule',scheduled:'Going out',posted:'Delivered'};
const FMT = {face:'Face reel',faceless:'Faceless reel',youtube:'YouTube',overlay:'Overlay',script:'Script',caption:'Caption'};
const KIND = {render:['R','p-or'],schedule:['S','p-bl'],script:['W','p-am'],voice:['V','p-or'],fix:['F','p-rd'],insight:['I','p-gr'],storyboard:['B','p-or'],post:['P','p-gr'],note:['N','']};
const D = {jobs:{}, series:[], activity:[], presets:{}, posts:{posts:[]}, insights:{reels:[]}, inbox:[]};
const SHA = {};
let token = null, sel = null, fSer = 'all', q = '', insDays = 30, wkOff = 0, actK = 'all', lastSync = null, syncErr = '';
try { token = localStorage.getItem('studio_token') || null; } catch {}

const toast = (t, ms = 3200) => { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => el.hidden = true, ms); };
const copy = async t => { try { await navigator.clipboard.writeText(t); toast('Copied'); } catch { toast('Select the text and copy it'); } };
const fmtDT = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString(undefined, {day:'numeric', month:'short', hour:'numeric', minute:'2-digit'}); };
const fmtD = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString(undefined, {day:'numeric', month:'short'}); };
const n0 = v => { const x = Number(v); return isFinite(x) ? x : 0; };
const kfmt = v => { v = n0(v); return v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e5 ? (v / 1e3).toFixed(0) + 'k' : v >= 1e4 ? (v / 1e3).toFixed(1) + 'k' : v.toLocaleString(); };
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function md(t) { return esc(t).split('\n').map(l => /^#{1,4}\s/.test(l) ? '<h4>' + l.replace(/^#+\s*/, '') + '</h4>' : l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(\[[^\]]{1,60}\])/g, '<span class="cue">$1</span>')).join('\n').replace(/<\/h4>\n/g, '</h4>'); }
const JOBS = () => Object.entries(D.jobs).map(([id, j]) => ({...j, _id: id}));
function stageOf(j) {
  if (j.stage && SCOL[j.stage]) return j.stage;
  const s = j.status;
  if (s === 'posted' || s === 'delivered') return 'posted';
  if (s === 'review' || s === 'changes') return j.format === 'script' ? 'script' : 'review';
  if (s === 'storyboard') return 'storyboard';
  if (s === 'running' || s === 'queued') return 'render';
  if (s === 'waiting') return 'voice';
  return j.script ? 'script' : 'idea';
}
const serOf = j => D.series.find(s => s.id === j.series) || null;
const isImg = o => o && o.src && ['thumb','still','sheet','storyboard'].includes(o.kind) && /\.(jpe?g|png|webp)$/i.test(o.src);
const isVid = o => o && o.src && /\.mp4$/i.test(o.src);
const thumbOf = j => localSrc(j.thumb_src) || localSrc(((j.outputs || []).find(o => o.kind === 'thumb' && o.src) || (j.outputs || []).find(isImg) || {}).src);

/* ---------- data: read ---------- */
const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
const b64enc = s => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(o); };
const api = (path, opt = {}) => fetch('https://api.github.com/repos/' + REPO + '/contents/' + path, {...opt, headers: {Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28', ...(opt.headers || {})}, cache: 'no-store'});
async function readFile(name) {
  if (token) {
    const r = await api(`${DIR}/${name}.json?ref=${BRANCH}&t=${Date.now()}`);
    if (r.status === 401 || r.status === 403) { const e = new Error('auth'); e.code = r.status; throw e; }
    if (!r.ok) throw new Error('GitHub ' + r.status);
    const j = await r.json(); SHA[name] = j.sha;
    if (j.content) return JSON.parse(b64dec(j.content));
    const raw = await fetch(j.download_url + '?t=' + Date.now(), {cache: 'no-store'}); return raw.json();
  }
  const r = await fetch(`data/${name}.json?t=${Date.now()}`, {cache: 'no-store'});
  if (!r.ok) throw new Error('site ' + r.status);
  return r.json();
}
async function loadAll(quiet) {
  try {
    const got = await Promise.all(FILES.map(f => readFile(f).catch(e => { if (e.code) throw e; return null; })));
    FILES.forEach((f, i) => { if (got[i] != null) D[f] = got[i]; });
    lastSync = new Date(); syncErr = '';
  } catch (e) {
    if (e.code === 401 || e.code === 403) { syncErr = 'Your GitHub key was refused. Reconnect.'; token = null; try { localStorage.removeItem('studio_token'); } catch {} return loadAll(quiet); }
    syncErr = 'Could not refresh. Showing the last copy.';
  }
  renderSync(); renderAll();
}
function renderSync() {
  const b = $('#syncbtn'); b.className = 'sync' + (syncErr ? ' err' : token ? ' on' : '');
  const t = lastSync ? lastSync.toLocaleTimeString(undefined, {hour:'numeric', minute:'2-digit'}) : '';
  $('#synctext').textContent = syncErr || (token ? `Edit mode · synced ${t}` : `View only · ${t}. Connect to edit`);
  $('#topsync').textContent = token ? `Synced ${t}` : 'View only';
}

/* ---------- data: write ---------- */
let writing = Promise.resolve();
function save(name, mutate, msg) {
  const run = async () => {
    if (!token) { openConnect(); throw new Error('Connect GitHub to make changes'); }
    for (let attempt = 0; attempt < 3; attempt++) {
      const cur = await readFile(name);
      const next = mutate(structuredClone(cur));
      const r = await api(`${DIR}/${name}.json`, {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({message: 'studio: ' + msg, content: b64enc(JSON.stringify(next, null, 1) + '\n'), sha: SHA[name], branch: BRANCH})});
      if (r.ok) { const j = await r.json(); SHA[name] = j.content.sha; D[name] = next; lastSync = new Date(); renderSync(); renderAll(); return next; }
      if (r.status === 409 || r.status === 422) continue;
      if (r.status === 401 || r.status === 403 || r.status === 404) throw new Error('GitHub refused the change (' + r.status + '). Check that your key can write to ' + REPO + '.');
      throw new Error('GitHub error ' + r.status);
    }
    throw new Error('Someone else changed this at the same time. Try again.');
  };
  const p = writing.then(run, run); writing = p.catch(() => {}); return p;
}
const actEntry = (kind, title, detail, job) => ({id: 'a-' + Date.now().toString(36), at: now(), kind, title, detail: detail || '', job: job || null, by: 'you', where: 'site'});
const logAct = (kind, title, detail, job) => save('activity', a => [actEntry(kind, title, detail, job), ...a].slice(0, 500), 'log ' + title).catch(() => {});
function saveJob(code, patch, msg) {
  return save('jobs', J => { const j = J[code]; if (!j) throw new Error('No job ' + code); Object.assign(j, patch, {updated: now()}); if (msg) j.log = [...(j.log || []), {at: now(), by: 'you', msg}].slice(-80); return J; }, code + ' ' + (msg || 'update'));
}
const nextCode = () => 'J-' + String(Math.max(0, ...Object.keys(D.jobs).map(c => parseInt(c.replace(/\D/g, '')) || 0)) + 1).padStart(4, '0');
const sendInbox = (type, text, extra) => save('inbox', I => [{id: 'r-' + Date.now().toString(36), at: now(), type, text, status: 'open', ...(extra || {})}, ...I], 'inbox ' + type);
const fail = e => toast(e.message || 'That did not save', 6000);

/* ---------- routing + panels ---------- */
const VIEWS = ['today','pipeline','series','calendar','insights','activity','inbox','style'];
function route() { const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'today'; VIEWS.forEach(x => $('#v-' + x).hidden = x !== v); $$('[data-v]').forEach(a => a.setAttribute('aria-current', a.dataset.v === v ? 'page' : 'false')); window.scrollTo(0, 0); }
addEventListener('hashchange', () => { if (!$('#drawer').hidden) openPanel(false); route(); }); route();
function openPanel(on) { $('#drawer').hidden = !on; $('#scrim').hidden = !on; if (!on) sel = null; }
$('#scrim').addEventListener('click', () => { openPanel(false); renderBoard(); });
addEventListener('keydown', e => { if (e.key === 'Escape') { openPanel(false); renderBoard(); } if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); openSend(); } });
function renderAll() { renderToday(); renderBoard(); renderSeries(); renderCal(); renderIns(); renderActivity(); renderInbox(); renderPresets(); const dr = $('#drawer'); if (sel && !dr.hidden && dr.dataset.kind === 'job' && !dr.contains(document.activeElement) && !$('#chg')?.offsetParent) { const y = dr.querySelector('.db')?.scrollTop || 0; renderJob(); const db = dr.querySelector('.db'); if (db) db.scrollTop = y; } }

/* ---------- connect (owner key) ---------- */
function openConnect() {
  $('#drawer').dataset.kind = 'connect';
  $('#drawer').innerHTML = `<div class="dh"><b style="font:800 18px var(--disp)">${token ? 'Edit mode is on' : 'Connect to edit'}</b><button class="btn sm ghost" data-x>Close</button></div><div class="db">
  <p style="margin:0">Anyone with this link can view the Studio. To change things here (approve, add ideas, schedule, send to Claude), connect a GitHub key that can write to <b>${esc(REPO)}</b>. The key stays in this browser only.</p>
  ${token ? `<div class="confirm"><b>Connected on this device.</b><span>Changes save to GitHub and show up in your Claude chats.</span><div class="actions"><button class="btn sm danger" id="disc">Disconnect this device</button></div></div>` : `
  <ol style="margin:0;padding-left:20px;line-height:1.7"><li>Open GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token.</li><li>Repository access: only <b>raxx21/reels-media</b>. Permissions: <b>Contents: Read and write</b>.</li><li>Copy the key and paste it below.</li></ol>
  <label class="field"><span>GitHub key</span><input type="password" id="tok" autocomplete="off" placeholder="github_pat_…"></label>
  <div class="actions"><button class="btn pri" id="tokgo">Connect</button><span class="kbdnote" id="tokmsg"></span></div>`}
  </div>`;
  openPanel(true);
  $('#drawer [data-x]').onclick = () => openPanel(false);
  if ($('#disc')) $('#disc').onclick = () => { token = null; try { localStorage.removeItem('studio_token'); } catch {} openPanel(false); toast('Disconnected. View only on this device.'); loadAll(); };
  if ($('#tokgo')) $('#tokgo').onclick = async () => {
    const t = $('#tok').value.trim(); if (!t) return;
    $('#tokmsg').textContent = 'Checking…';
    const r = await fetch('https://api.github.com/repos/' + REPO, {headers: {Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json'}}).catch(() => null);
    const j = r && r.ok ? await r.json() : null;
    if (!j) { $('#tokmsg').textContent = 'GitHub refused that key.'; return; }
    if (!j.permissions || !j.permissions.push) { $('#tokmsg').textContent = 'That key can read but not write. Give it Contents: Read and write.'; return; }
    token = t; try { localStorage.setItem('studio_token', t); } catch {}
    openPanel(false); toast('Connected. Edit mode on.'); loadAll();
  };
}
$('#syncbtn').onclick = openConnect;

/* ---------- TODAY ---------- */
const attnJobs = () => JOBS().filter(j => ['script','storyboard','review','voice'].includes(stageOf(j))).sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
const allPosts = () => {
  const list = (D.posts.posts || []).map(p => ({...p, url: safeUrl(p.url)}));
  (D.inbox || []).filter(r => r.type === 'schedule' && r.status === 'open').forEach(r => (r.plan || []).forEach(p => list.push({at: p.at, network: p.network, type: p.type, status: 'REQUESTED', title: r.title || r.job, job: r.job, url: ''})));
  return list.filter(p => p.at).sort((a, b) => a.at.localeCompare(b.at));
};
function renderToday() {
  const h = new Date().getHours(); $('#hello').textContent = (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + ', Rajesh';
  const jobs = JOBS(), attn = attnJobs(), today = ymd(new Date()), ps = allPosts(), out = ps.filter(p => p.at.slice(0, 10) >= today), todays = out.filter(p => p.at.slice(0, 10) === today);
  const openIn = (D.inbox || []).filter(r => r.status === 'open').length;
  $('#n-attn').textContent = attn.length; $('#n-attn').hidden = !attn.length; $('#n-inbox').textContent = openIn; $('#n-inbox').hidden = !openIn;
  $('#todayline').textContent = `${attn.length ? attn.length + (attn.length === 1 ? ' reel needs' : ' reels need') + ' you' : 'Nothing waiting on you'} · ${todays.length} ${todays.length === 1 ? 'post goes' : 'posts go'} out today · ${jobs.length} jobs in the studio`;
  const counts = STAGES.map(([k]) => jobs.filter(j => stageOf(j) === k).length), tot = counts.reduce((a, b) => a + b, 0) || 1;
  $('#strip').innerHTML = STAGES.map(([k, l], i) => counts[i] ? `<button style="flex:${Math.max(counts[i], tot * .045)};background:${SCOL[k]}" title="${l}: ${counts[i]}">${counts[i]}</button>` : '').join('') || '<div class="empty" style="flex:1;padding:12px">No jobs yet</div>';
  $('#stripkey').innerHTML = STAGES.map(([k, l], i) => `<span><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${SCOL[k]};margin-right:5px"></i>${l} ${counts[i]}</span>`).join('');
  $('#todo').innerHTML = attn.slice(0, 6).map(j => `<button class="trow" data-job="${esc(j._id)}"><span class="sw" style="background:${SCOL[stageOf(j)]}"></span><span><b>${esc(j.title)}</b><small>${esc(j._id)} · ${esc(NEXT[stageOf(j)])}</small></span><span class="pill p-or">${esc(STAGES.find(s => s[0] === stageOf(j))[1])}</span></button>`).join('') || '<div class="empty">Nothing is waiting on you. Send Claude the next idea.</div>';
  $('#goingout').innerHTML = out.slice(0, 6).map(srow).join('') || '<div class="empty">Nothing scheduled. Press Schedule a post in the Calendar.</div>';
  const R = (D.insights.reels || []).slice().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  if (R.length) { const mx = Math.max(...R.map(r => r.views), 1), best = R.reduce((a, b) => b.views > a.views ? b : a);
    $('#perfh').textContent = 'Latest reels';
    $('#perf').innerHTML = R.map(r => `<div class="bar ${r === best ? 'lead' : ''}"><span class="lb">${esc(r.title)}</span><span class="v">${kfmt(r.views)}</span><div class="tr"><span style="width:${(r.views / mx * 100).toFixed(1)}%"></span></div></div>`).join(''); }
  else $('#perf').innerHTML = '<div class="empty">No reel numbers yet.</div>';
  $('#recent').innerHTML = (D.activity || []).slice(0, 6).map(arow).join('') || '<div class="empty">Activity from your chats appears here.</div>';
}
function srow(p) {
  const d = new Date(p.at), isT = ymd(d) === ymd(new Date());
  const st = p.status === 'PUBLISHED' ? ['Live','p-gr'] : p.status === 'PUBLISHING' ? ['Publishing','p-am'] : p.status === 'ERROR' ? ['Failed','p-rd'] : p.status === 'REQUESTED' ? ['Sent to Claude','p-am'] : ['Scheduled','p-bl'];
  return `<div class="srow"><div class="tm">${esc(d.toLocaleTimeString(undefined, {hour:'numeric', minute:'2-digit'}))}<small>${isT ? 'Today' : esc(d.toLocaleDateString(undefined, {weekday:'short', day:'numeric', month:'short'}))}</small></div><div><div class="tx">${esc(p.title)}</div><div class="actions" style="margin-top:6px"><span class="pill ${p.network === 'youtube' ? 'p-bl' : 'p-or'}">${p.network === 'youtube' ? 'YouTube Short' : p.type === 'TRIAL_REEL' ? 'IG Trial Reel' : 'Instagram'}</span><span class="pill ${st[1]}"><i></i>${st[0]}</span>${p.job ? `<button class="link" data-job="${esc(p.job)}">${esc(p.job)}</button>` : ''}</div></div><div class="act2">${p.url ? `<a class="btn sm" href="${esc(p.url)}" target="_blank" rel="noopener">Open</a>` : ''}</div></div>`;
}
function arow(a) { const k = KIND[a.kind] || KIND.note; return `<div class="arow"><span class="ic pill ${k[1]}" style="padding:0">${k[0]}</span><div><b>${esc(a.title)}</b>${a.detail ? `<p>${esc(a.detail)}</p>` : ''}<time>${esc(fmtDT(a.at))}${a.job ? ' · ' + esc(a.job) : ''}${a.by === 'claude' ? ' · Claude' : a.by === 'you' ? ' · You' : ''}${a.where === 'site' ? ' on the site' : a.where === 'chat' ? ' in chat' : ''}</time></div></div>`; }
$('#strip').addEventListener('click', () => location.hash = '#pipeline');
document.addEventListener('click', e => { const b = e.target.closest('[data-job]'); if (b && D.jobs[b.dataset.job]) { sel = b.dataset.job; renderJob(); } });

/* ---------- PIPELINE ---------- */
function renderBoard() {
  $('#serchips').innerHTML = [['all','All'], ...D.series.map(s => [s.id, s.name])].map(([k, l]) => `<button class="chip" data-ser="${esc(k)}" aria-pressed="${fSer === k}">${esc(l)}</button>`).join('');
  const list = JOBS().filter(j => (fSer === 'all' || j.series === fSer) && (!q || [j.title, j.brief, j.script, j._id, j.caption].join(' ').toLowerCase().includes(q)));
  $('#board').innerHTML = STAGES.map(([k, l]) => { const js = list.filter(j => stageOf(j) === k).sort((a, b) => String(b.updated || b.created || '').localeCompare(String(a.updated || a.created || '')));
    return `<div class="col"><div class="colh">${l}<span>${js.length}</span></div>${js.map(jcard).join('') || '<div class="muted small" style="padding:4px 6px">Empty</div>'}</div>`; }).join('');
}
function jcard(j) {
  const s = serOf(j), col = (s && /^#[0-9a-f]{6}$/i.test(s.color)) ? s.color : SCOL[stageOf(j)], th = thumbOf(j);
  return `<button class="jc" data-job="${esc(j._id)}" aria-current="${sel === j._id}"><div class="th" style="background:${col}">${th ? `<img src="${esc(th)}" alt="" loading="lazy">` : ''}<b>${esc(s ? s.name : FMT[j.format] || j.format)}</b></div><div class="bd"><div class="mt"><span>${esc(j._id)}</span><span>${esc(fmtD(j.updated || j.created))}</span></div><div class="tt">${esc(j.title)}</div><div class="nx">${esc(NEXT[stageOf(j)])}</div></div></button>`;
}
$('#serchips').addEventListener('click', e => { const b = e.target.closest('[data-ser]'); if (b) { fSer = b.dataset.ser; renderBoard(); } });
$('#q').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); renderBoard(); });

/* ---------- JOB DRAWER ---------- */
function renderJob() {
  const raw = D.jobs[sel]; if (!raw) return; const j = {...raw, _id: sel};
  const st = stageOf(j), si = STAGES.findIndex(s => s[0] === st), s = serOf(j), outs = j.outputs || [];
  const vids = outs.filter(isVid).map(o => localSrc(o.src)).filter(Boolean), finalV = localSrc(j.media_url), video = finalV || vids[vids.length - 1];
  const stills = outs.filter(isImg).filter(o => o.kind !== 'thumb'), files = outs.filter(o => !o.src);
  const A = [];
  if (st === 'script') A.push(`<button class="btn pri" data-a="approve">Approve script</button>`, `<button class="btn" data-a="changes">Ask for changes</button>`);
  if (st === 'storyboard') A.push(`<button class="btn pri" data-a="approvesb">Approve storyboard</button>`, `<button class="btn" data-a="changes">Ask for changes</button>`);
  if (st === 'review' && j.media_url) A.push(`<button class="btn pri" data-a="schedule">Schedule it</button>`);
  if (st === 'review') A.push(`<button class="btn" data-a="changes">Ask for changes</button>`);
  if (st === 'idea') A.push(`<button class="btn pri" data-a="write">Ask Claude to write it</button>`);
  if (st === 'scheduled') A.push(`<button class="btn" data-a="posted">Mark as done</button>`);
  if (st === 'posted' && j.media_url) A.push(`<button class="btn" data-a="schedule">Schedule again</button>`);
  $('#drawer').dataset.kind = 'job';
  $('#drawer').innerHTML = `<div class="dh"><span class="muted small">${esc(j._id)} · ${esc(FMT[j.format] || j.format)}${s ? ' · ' + esc(s.name) : ''}${j.episode_label ? ' · ' + esc(j.episode_label) : ''}</span><button class="btn sm ghost" data-a="close">Close</button></div>
  <div class="db">
    <div><h3>${esc(j.title)}</h3><div class="steps" style="margin-top:14px">${STAGES.map((x, i) => `<div class="${i < si ? 'done' : i === si ? 'now' : ''}" title="${x[1]}"></div>`).join('')}</div><div class="stepl"><span>${esc(STAGES[si][1])}</span><span>${esc(NEXT[st])}</span></div></div>
    ${A.length ? `<div class="actions">${A.join('')}</div>` : ''}
    ${j.changes && j.status === 'changes' ? `<div class="confirm"><b>Changes asked</b><span>${esc(j.changes)}</span></div>` : ''}
    <div id="chg" class="blk" hidden><div class="field"><span>What should change?</span><textarea id="chgt" rows="3"></textarea></div><div class="actions"><button class="btn pri" data-a="sendchg">Send to Claude</button><button class="btn ghost" data-a="nochg">Cancel</button></div></div>
    ${video ? `<div class="blk"><div class="lab">Video${finalV ? ' (final)' : ''}</div><video class="player" src="${esc(video)}" controls playsinline preload="metadata"></video></div>` : ''}
    ${stills.length ? `<div class="blk"><div class="lab">${stills.some(o => o.kind === 'storyboard') ? 'Storyboard' : 'Stills'}</div><div class="stills">${stills.map(x => { const u = localSrc(x.src); return u ? `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="${esc(x.name || 'Still')}" loading="lazy"></a>` : ''; }).join('')}</div></div>` : ''}
    ${(j.posts || []).length ? `<div class="blk"><div class="lab">Posts</div><div class="files">${j.posts.map(p => `<div class="file"><span class="n">${esc(p.network === 'youtube' ? 'YouTube Short' : 'Instagram ' + (p.type === 'TRIAL_REEL' ? 'Trial Reel' : 'Reel'))} · ${esc(fmtDT(p.at))}</span>${safeUrl(p.url) ? `<a href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener">Open</a>` : `<span class="muted small">${esc(p.status || 'scheduled')}</span>`}</div>`).join('')}</div></div>` : ''}
    ${j.caption ? `<div class="blk"><div class="lab">Caption <button class="btn sm" data-a="copycap">Copy</button></div><div class="text">${esc(j.caption)}</div></div>` : ''}
    ${j.script ? `<div class="blk"><div class="lab">Script <button class="btn sm" data-a="copyscript">Copy</button></div><div class="text">${md(j.script)}</div></div>` : ''}
    ${files.length ? `<div class="blk"><div class="lab">Files</div><div class="files">${files.map(f => `<div class="file"><span class="n">${esc(f.name || f.kind)}</span><span class="muted small">${esc(f.note || '')}</span></div>`).join('')}</div></div>` : ''}
    <div class="blk"><div class="lab">Brief</div><textarea id="dbrief" rows="4">${esc(j.brief || '')}</textarea><div class="actions"><button class="btn sm" data-a="savebrief">Save brief</button><select id="dser" style="width:auto" aria-label="Series"><option value="">No series</option>${D.series.map(x => `<option value="${esc(x.id)}" ${j.series === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select><select id="dstage" style="width:auto" aria-label="Stage">${STAGES.map(([k, l]) => `<option value="${k}" ${k === st ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
    <div class="blk"><div class="lab">History</div><div class="act">${(j.log || []).slice().reverse().map(l => `<div class="arow"><span class="ic pill ${l.by === 'claude' ? 'p-or' : ''}" style="padding:0">${l.by === 'claude' ? 'C' : 'R'}</span><div><p style="margin:0;color:var(--ink)">${esc(l.msg)}</p><time>${esc(fmtDT(l.at))}</time></div></div>`).join('') || '<span class="muted small">Nothing yet.</span>'}</div></div>
    <div class="blk"><div class="actions"><button class="btn sm danger" data-a="del">Delete job</button></div><div id="delb" class="confirm bad" hidden>Delete ${esc(j.title)} and its history? GitHub keeps the old version, but it leaves the Studio.<div class="actions"><button class="btn sm danger" data-a="delyes">Delete</button><button class="btn sm ghost" data-a="delno">Keep</button></div></div></div>
  </div>`;
  openPanel(true); renderBoard();
}
$('#drawer').addEventListener('change', e => { if ($('#drawer').dataset.kind !== 'job') return; const code = sel; if (!code) return;
  if (e.target.id === 'dser') saveJob(code, {series: e.target.value || null}, 'Moved to series ' + (e.target.value || 'none')).then(() => toast('Saved'), fail);
  if (e.target.id === 'dstage') saveJob(code, {stage: e.target.value}, 'Moved to ' + e.target.value).then(() => { toast('Saved'); logAct('note', `${code} moved to ${e.target.value}`, D.jobs[code]?.title, code); }, fail); });
$('#drawer').addEventListener('click', e => {
  if ($('#drawer').dataset.kind !== 'job') return;
  const b = e.target.closest('[data-a]'); if (!b) return; const code = sel, j = D.jobs[code]; const a = b.dataset.a;
  if (a === 'close') { openPanel(false); renderBoard(); return; }
  if (!j) return;
  const done = t => () => toast(t);
  if (a === 'approve') saveJob(code, {stage: 'voice', status: 'waiting'}, 'Approved the script').then(() => { logAct('script', 'Approved script: ' + j.title, 'Next: the voiceover, in a Claude chat.', code); sendInbox('approved', `Script approved for ${code}. Generate the voiceover.`, {job: code}).catch(() => {}); toast('Approved. Claude picks it up in your next chat.'); }, fail);
  else if (a === 'approvesb') saveJob(code, {stage: 'render', status: 'queued', approved: true}, 'Approved the storyboard').then(() => { logAct('storyboard', 'Approved storyboard: ' + j.title, '', code); sendInbox('approved', `Storyboard approved for ${code}. Render it.`, {job: code}).catch(() => {}); toast('Approved. Claude renders it in your next chat.'); }, fail);
  else if (a === 'changes') { $('#chg').hidden = false; $('#chgt').focus(); }
  else if (a === 'nochg') $('#chg').hidden = true;
  else if (a === 'sendchg') { const t = $('#chgt').value.trim(); if (!t) return toast('Write what should change'); saveJob(code, {changes: t, status: 'changes'}, 'Asked for changes: ' + t).then(() => { sendInbox('changes', t, {job: code}).catch(() => {}); logAct('note', 'Changes asked on ' + code, t, code); toast('Sent to Claude.'); }, fail); }
  else if (a === 'posted') saveJob(code, {stage: 'posted', status: 'posted'}, 'Marked as done').then(done('Saved'), fail);
  else if (a === 'copycap') copy(j.caption || ''); else if (a === 'copyscript') copy(j.script || '');
  else if (a === 'savebrief') saveJob(code, {brief: $('#dbrief').value}, 'Updated the brief').then(done('Brief saved'), fail);
  else if (a === 'write') openSend(`Write the script for ${code} "${j.title}" in my format and save it to the job.`, code);
  else if (a === 'schedule') openSchedule(code);
  else if (a === 'del') $('#delb').hidden = false; else if (a === 'delno') $('#delb').hidden = true;
  else if (a === 'delyes') save('jobs', J => { delete J[code]; return J; }, 'delete ' + code).then(() => { openPanel(false); toast('Job deleted'); logAct('note', 'Deleted ' + code, j.title); }, fail);
});

/* ---------- SERIES ---------- */
function renderSeries() {
  const jobs = JOBS();
  $('#serieslist').innerHTML = D.series.map(s => { const eps = jobs.filter(j => j.series === s.id).sort((a, b) => n0(a.episode) - n0(b.episode) || String(a.created).localeCompare(String(b.created)));
    const col = /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#f26a1b';
    return `<div class="ser"><div class="hd" style="background:${col}"><h3>${esc(s.name)}</h3><p>${esc(s.about || '')}</p></div><div class="bd">
      <div><div class="sec" style="margin-bottom:6px"><b class="small">Episodes</b><span class="muted small">${eps.length}</span></div><div class="eps">${eps.map(j => `<button class="ep" data-job="${esc(j._id)}"><span class="no">${esc(j.episode_label || '—')}</span><span class="nm">${esc(j.title)}</span><span class="pill" style="background:${SCOL[stageOf(j)]}22;color:${SCOL[stageOf(j)]}">${esc(STAGES.find(x => x[0] === stageOf(j))[1])}</span></button>`).join('') || '<span class="muted small">No episodes yet.</span>'}</div></div>
      <div><div class="sec" style="margin-bottom:6px"><b class="small">Ideas backlog</b></div><div class="ideas">${(s.ideas || []).map((i, k) => `<div class="idea"><span>${esc(i.title)}${i.note ? `<br><small class="muted">${esc(i.note)}</small>` : ''}</span><button class="link" data-write="${esc(s.id)}:${k}">Write it</button></div>`).join('') || '<span class="muted small">No ideas yet.</span>'}</div>
      <form class="addidea" data-ser="${esc(s.id)}" style="margin-top:8px"><input type="text" placeholder="Add an idea" aria-label="New idea for ${esc(s.name)}"><button class="btn sm">Add</button></form></div></div></div>`; }).join('') || '<div class="empty">No series yet.</div>';
}
$('#serieslist').addEventListener('submit', e => { e.preventDefault(); const f = e.target.closest('.addidea'); const inp = f.querySelector('input'); const t = inp.value.trim(); if (!t) return; const sid = f.dataset.ser;
  save('series', S => { const s = S.find(x => x.id === sid); if (!s) throw new Error('No series'); s.ideas = [...(s.ideas || []), {title: t, note: '', added: now()}]; return S; }, 'idea ' + t).then(() => { inp.value = ''; toast('Idea added'); logAct('note', 'New idea for ' + (D.series.find(x => x.id === sid) || {}).name, t); }, fail); });
$('#serieslist').addEventListener('click', e => { const b = e.target.closest('[data-write]'); if (!b) return; const [sid, k] = b.dataset.write.split(':'); const s = D.series.find(x => x.id === sid); const i = s && (s.ideas || [])[+k]; if (i) openSend(`Write the next ${s.name} script: ${i.title}. ${i.note || ''}`.trim()); });

/* ---------- CALENDAR ---------- */
function weekRange() { const d = new Date(); d.setHours(0, 0, 0, 0); const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow + wkOff * 7); const e = new Date(d); e.setDate(e.getDate() + 6); return [d, e]; }
function renderCal() {
  const [a, e] = weekRange(), ps = allPosts(), today = ymd(new Date());
  $('#week').innerHTML = [...Array(7)].map((_, i) => { const d = new Date(a); d.setDate(a.getDate() + i); const k = ymd(d), dp = ps.filter(p => p.at.slice(0, 10) === k);
    return `<div class="day ${k === today ? 'today' : ''}"><h4>${esc(d.toLocaleDateString(undefined, {weekday:'short'}))}<b>${d.getDate()}</b></h4>${dp.map(p => `<a class="dp ${p.status === 'REQUESTED' ? 'req' : p.network === 'youtube' ? 'yt' : 'ig'}" ${p.url ? `href="${esc(p.url)}" target="_blank" rel="noopener"` : ''}>${esc(new Date(p.at).toLocaleTimeString(undefined, {hour:'numeric', minute:'2-digit'}))} ${esc(String(p.title).slice(0, 40))}</a>`).join('')}</div>`; }).join('');
  $('#callisth').textContent = `${a.toLocaleDateString(undefined, {day:'numeric', month:'short'})} – ${e.toLocaleDateString(undefined, {day:'numeric', month:'short'})}`;
  const inWk = ps.filter(p => p.at.slice(0, 10) >= ymd(a) && p.at.slice(0, 10) <= ymd(e));
  $('#callist').innerHTML = inWk.map(srow).join('') || '<div class="empty">No posts this week.</div>';
  $('#calfresh').textContent = D.posts.updated ? 'Metricool snapshot ' + fmtDT(D.posts.updated) : '';
}
$('#wkprev').onclick = () => { wkOff--; renderCal(); }; $('#wknext').onclick = () => { wkOff++; renderCal(); }; $('#wknow').onclick = () => { wkOff = 0; renderCal(); };
$('#schedbtn').onclick = () => openSchedule();

function openSchedule(code) {
  const ready = JOBS().filter(j => j.media_url).sort((a, b) => b._id.localeCompare(a._id));
  const j = ready.find(x => x._id === code) || ready[0];
  const t = new Date(); t.setDate(t.getDate() + (t.getHours() >= 20 ? 1 : 0));
  $('#drawer').dataset.kind = 'sched';
  $('#drawer').innerHTML = `<div class="dh"><b style="font:800 18px var(--disp)">Schedule a post</b><button class="btn sm ghost" data-x>Close</button></div><div class="db">
   <p class="muted small" style="margin:0">This sends the request to Claude. Claude schedules it in Metricool in your next chat and the calendar updates.</p>
   ${ready.length ? '' : '<div class="empty">No finished reel has a hosted video yet.</div>'}
   <label class="field"><span>Reel</span><select id="sjob">${ready.map(x => `<option value="${esc(x._id)}" ${j && x._id === j._id ? 'selected' : ''}>${esc(x._id)} · ${esc(x.title)}</option>`).join('')}</select></label>
   <label class="check"><input type="checkbox" id="sig" checked><span><b>Instagram</b><small>Reel or Trial Reel</small></span></label>
   <label class="field" id="sigtw"><span>Instagram type</span><select id="sigt"><option value="TRIAL_REEL">Trial Reel (non-followers first)</option><option value="REEL">Reel (everyone)</option></select></label>
   <label class="check"><input type="checkbox" id="syt" checked><span><b>YouTube Short</b><small>Public</small></span></label>
   <div class="two"><label class="field"><span>Instagram time</span><input type="date" id="sigd" value="${ymd(t)}"><input type="time" id="sigh" value="21:00"></label><label class="field"><span>YouTube time</span><input type="date" id="sytd" value="${ymd(t)}"><input type="time" id="syth" value="16:00"></label></div>
   <label class="check"><input type="checkbox" id="sbest"><span><b>Let Claude pick the best times</b><small>From your Metricool audience data for those days</small></span></label>
   <label class="field"><span>Instagram caption (max 5 hashtags)</span><textarea id="scap" rows="5"></textarea></label>
   <label class="field"><span>YouTube title</span><input type="text" id="syttl"></label>
   <label class="field"><span>YouTube description</span><textarea id="sytd2" rows="5"></textarea></label>
   <div id="sconf"></div>
   <div class="actions"><button class="btn pri" id="sreview" ${ready.length ? '' : 'disabled'}>Review</button></div></div>`;
  const fill = () => { const x = D.jobs[$('#sjob').value]; if (!x) return; $('#scap').value = x.caption || ''; $('#syttl').value = x.yt_title || (String(x.title).slice(0, 90) + ' #shorts'); $('#sytd2').value = x.yt_description || x.caption || ''; $('#sconf').innerHTML = ''; };
  fill(); $('#sjob').onchange = fill; $('#sig').onchange = () => $('#sigtw').hidden = !$('#sig').checked;
  $('#drawer [data-x]').onclick = () => openPanel(false);
  $('#sreview').onclick = () => {
    const code = $('#sjob').value, x = D.jobs[code]; const plan = [];
    if ($('#sig').checked) plan.push({network: 'instagram', type: $('#sigt').value, at: `${$('#sigd').value}T${$('#sigh').value}:00`});
    if ($('#syt').checked) plan.push({network: 'youtube', type: 'short', at: `${$('#sytd').value}T${$('#syth').value}:00`});
    if (!x || !plan.length) return toast('Pick a reel and at least one platform');
    const tags = ($('#scap').value.match(/#\w+/g) || []).length, past = !$('#sbest').checked && plan.some(p => new Date(p.at) < new Date());
    $('#sconf').innerHTML = `<div class="confirm ${past || tags > 5 ? 'bad' : ''}"><b>Send ${esc(code)} “${esc(x.title)}” to Claude for scheduling?</b>${plan.map(p => `<span>• ${p.network === 'youtube' ? 'YouTube Short' : 'Instagram ' + (p.type === 'TRIAL_REEL' ? 'Trial Reel' : 'Reel')} ${$('#sbest').checked ? 'on ' + esc(p.at.slice(0, 10)) + ' at the best time' : 'at ' + esc(fmtDT(p.at))}</span>`).join('')}${tags > 5 ? '<span>The caption has more than 5 hashtags.</span>' : ''}${past ? '<span>One of these times is in the past.</span>' : ''}<div class="actions"><button class="btn pri" id="sgo" ${past ? 'disabled' : ''}>Yes, send</button><button class="btn ghost" id="sno">Cancel</button></div></div>`;
    $('#sno').onclick = () => $('#sconf').innerHTML = '';
    $('#sgo').onclick = () => { $('#sgo').disabled = true;
      sendInbox('schedule', `Schedule ${code} on ${plan.map(p => p.network).join(' + ')}`, {job: code, title: x.title, plan, best_time: $('#sbest').checked, caption: $('#scap').value, yt_title: $('#syttl').value.slice(0, 100), yt_description: $('#sytd2').value})
        .then(() => { logAct('schedule', `Schedule request for ${code}`, plan.map(p => (p.network === 'youtube' ? 'YouTube ' : 'Instagram ') + p.at.replace('T', ' ').slice(0, 16)).join(' · '), code); openPanel(false); toast('Sent. Claude schedules it in your next chat.'); location.hash = '#calendar'; }, e => { $('#sgo').disabled = false; fail(e); }); };
  };
  openPanel(true);
}

/* ---------- INSIGHTS ---------- */
const insDate = s => { const m = String(s).match(/^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?/); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0))) : null; };
function renderIns() {
  const all = (D.insights.reels || []), cut = insDays ? Date.now() - insDays * 864e5 : 0;
  const R = all.filter(r => { const d = insDate(r.at); return d && d.getTime() >= cut; }).sort((a, b) => b.at.localeCompare(a.at));
  $('#insfresh').textContent = D.insights.updated ? 'Metricool snapshot ' + fmtDT(D.insights.updated) : '';
  if (!R.length) { $('#kpis').innerHTML = ''; $('#insbars').innerHTML = '<div class="empty">No reels in this period.</div>'; $('#instable').innerHTML = ''; $('#insh').textContent = 'Insights'; return; }
  const sum = k => R.reduce((a, r) => a + n0(r[k]), 0), avg = k => sum(k) / R.length;
  const best = R.reduce((a, b) => b.views > a.views ? b : a), saveRate = sum('saves') / Math.max(1, sum('reach')) * 100;
  $('#insh').textContent = `Top reel: ${best.title.length > 34 ? best.title.slice(0, 32) + '…' : best.title}`;
  $('#insline').textContent = `${R.length} reels ${insDays ? 'in the last ' + insDays + ' days' : 'in total'}. It got ${kfmt(best.views)} views, ${Math.round(best.views / Math.max(1, avg('views')) * 10) / 10}× your average.`;
  $('#kpis').innerHTML = [[kfmt(sum('views')), 'Views'], [kfmt(sum('reach')), 'Accounts reached'], [avg('watch').toFixed(1) + ' s', 'Avg watch time'], [avg('skip').toFixed(0) + '%', 'Skip rate'], [kfmt(sum('saves')), 'Saves'], [saveRate.toFixed(1) + '%', 'Save rate']].map(([v, l]) => `<div class="kpi"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');
  const mx = Math.max(...R.map(r => r.views), 1);
  $('#insbars').innerHTML = R.slice().sort((a, b) => b.views - a.views).slice(0, 15).map(r => `<div class="bar ${r === best ? 'lead' : ''}"><span class="lb">${safeUrl(r.url) ? `<a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener" style="color:inherit">${esc(r.title)}</a>` : esc(r.title)}</span><span class="v">${kfmt(r.views)}</span><div class="tr"><span style="width:${Math.max(.5, r.views / mx * 100).toFixed(1)}%"></span></div></div>`).join('');
  $('#instable').innerHTML = `<thead><tr><th>Reel</th><th>Posted</th><th>Views</th><th>Reach</th><th>Watch</th><th>Skip</th><th>Likes</th><th>Comments</th><th>Saves</th><th>Shares</th></tr></thead><tbody>${R.map(r => { const d = insDate(r.at); return `<tr><td>${safeUrl(r.url) ? `<a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${esc(r.title)}</a>` : esc(r.title)}</td><td>${d ? esc(d.toLocaleDateString(undefined, {day:'numeric', month:'short'})) : ''}</td><td>${kfmt(r.views)}</td><td>${kfmt(r.reach)}</td><td>${n0(r.watch).toFixed(1)} s</td><td>${n0(r.skip).toFixed(0)}%</td><td>${kfmt(r.likes)}</td><td>${kfmt(r.comments)}</td><td>${kfmt(r.saves)}</td><td>${kfmt(r.shares)}</td></tr>`; }).join('')}</tbody>`;
}
$('#insrange').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b) return; insDays = +b.dataset.d; $$('#insrange .chip').forEach(x => x.setAttribute('aria-pressed', x === b)); renderIns(); });

/* ---------- ACTIVITY ---------- */
function renderActivity() {
  $('#actchips').innerHTML = [['all','All'],['script','Scripts'],['voice','Voice'],['storyboard','Storyboards'],['render','Renders'],['schedule','Schedules'],['post','Posts'],['fix','Fixes'],['note','Notes']].map(([k, l]) => `<button class="chip" data-k="${k}" aria-pressed="${actK === k}">${l}</button>`).join('');
  const list = (D.activity || []).filter(a => actK === 'all' || a.kind === actK).sort((a, b) => String(b.at).localeCompare(String(a.at))); let last = '', h = '';
  for (const a of list) { const d = new Date(a.at).toLocaleDateString(undefined, {weekday:'long', day:'numeric', month:'long'}); if (d !== last) { h += `<div class="daycap">${esc(d)}</div>`; last = d; } h += arow(a); }
  $('#actlist').innerHTML = h || '<div class="empty">Nothing here yet.</div>';
}
$('#actchips').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { actK = b.dataset.k; renderActivity(); } });

/* ---------- INBOX (to Claude) ---------- */
const RT = {ask:'Message', schedule:'Schedule', changes:'Changes', approved:'Approved', idea:'Idea'};
function renderInbox() {
  const I = (D.inbox || []).slice().sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || String(b.at).localeCompare(String(a.at)));
  $('#inboxlist').innerHTML = I.map(r => `<div class="arow"><span class="ic pill ${r.status === 'open' ? 'p-am' : 'p-gr'}" style="padding:0">${r.status === 'open' ? '•' : '✓'}</span><div><b>${esc(RT[r.type] || 'Message')}${r.job ? ' · ' + esc(r.job) : ''}</b><p>${esc(r.text)}</p>${r.reply ? `<p style="color:var(--gr)">Claude: ${esc(r.reply)}</p>` : ''}<time>${esc(fmtDT(r.at))} · ${r.status === 'open' ? 'waiting for your next chat' : 'done ' + esc(fmtDT(r.done_at))}</time></div></div>`).join('') || '<div class="empty">Nothing sent yet. Anything you send here shows up in your next Claude chat.</div>';
}
function openSend(prefill, job) {
  $('#drawer').dataset.kind = 'send';
  $('#drawer').innerHTML = `<div class="dh"><div><b style="font:800 18px var(--disp)">Send to Claude</b><div class="muted small">Picked up in your next chat. Say "sync studio" there.</div></div><button class="btn sm ghost" data-x>Close</button></div><div class="db">
    <label class="field"><span>Message</span><textarea id="sendt" rows="6" placeholder="Write the next App Andar Se script on BookMyShow seat lock…">${esc(prefill || '')}</textarea></label>
    <label class="field"><span>About a job (optional)</span><select id="sendj"><option value="">None</option>${JOBS().sort((a, b) => b._id.localeCompare(a._id)).map(x => `<option value="${esc(x._id)}" ${x._id === job ? 'selected' : ''}>${esc(x._id)} · ${esc(x.title)}</option>`).join('')}</select></label>
    <div class="actions"><button class="btn pri" id="sendgo">Send</button></div>
    <div class="sugg" style="padding:0"><button class="chip" data-q="Write the next App Andar Se script.">Next App Andar Se script</button><button class="chip" data-q="Refresh my reel insights and calendar from Metricool.">Refresh insights</button><button class="chip" data-q="What should I make next, based on my numbers?">What next?</button></div></div>`;
  openPanel(true);
  $('#drawer [data-x]').onclick = () => openPanel(false);
  $('#drawer .sugg').onclick = e => { const b = e.target.closest('[data-q]'); if (b) $('#sendt').value = b.dataset.q; };
  $('#sendgo').onclick = () => { const t = $('#sendt').value.trim(); if (!t) return toast('Write a message'); $('#sendgo').disabled = true;
    sendInbox('ask', t, $('#sendj').value ? {job: $('#sendj').value} : {}).then(() => { openPanel(false); toast('Sent. It shows up in your next Claude chat.'); }, e => { $('#sendgo').disabled = false; fail(e); }); };
  setTimeout(() => $('#sendt').focus(), 30);
}
$('#ask').onclick = () => openSend(); $('#inboxnew').onclick = () => openSend();

/* ---------- STYLE BOOK ---------- */
const PORD = ['general','face','faceless','youtube','overlay','script','caption'];
function renderPresets() {
  if (document.activeElement && document.activeElement.closest && document.activeElement.closest('.preset')) return;
  const P = D.presets || {}, keys = [...PORD.filter(k => P[k]), ...Object.keys(P).filter(k => !PORD.includes(k))];
  $('#presets').innerHTML = keys.map(k => `<div class="card preset"><div class="sec"><h2 class="h">${esc(P[k].name || k)}</h2><span class="muted small">${esc(fmtD(P[k].updated))}</span></div><p class="muted small" style="margin:0 0 8px">${esc(P[k].summary || '')}</p><textarea rows="12" aria-label="${esc(P[k].name || k)} rules">${esc(P[k].rules || '')}</textarea><div class="actions" style="margin-top:8px"><button class="btn sm pri" data-save="${esc(k)}">Save rules</button></div></div>`).join('') || '<div class="empty">No rules yet.</div>';
}
$('#presets').addEventListener('click', e => { const b = e.target.closest('[data-save]'); if (!b) return; const k = b.dataset.save, v = b.closest('.preset').querySelector('textarea').value; b.blur();
  save('presets', P => { P[k] = {...(P[k] || {}), rules: v, updated: now()}; return P; }, 'style book ' + k).then(() => { toast('Rules saved'); logAct('note', 'Style Book updated: ' + k); }, fail); });

/* ---------- NEW JOB ---------- */
$('#newbtn').onclick = () => {
  $('#drawer').dataset.kind = 'new';
  $('#drawer').innerHTML = `<div class="dh"><b style="font:800 18px var(--disp)">New job</b><button class="btn sm ghost" data-x>Close</button></div><div class="db">
  <div class="formats" id="nf">${Object.entries(FMT).map(([k, l]) => `<button class="fmt" data-f="${k}" aria-pressed="${k === 'faceless'}"><b>${l}</b></button>`).join('')}</div>
  <label class="field"><span>Title</span><input type="text" id="nt" placeholder="e.g. BookMyShow seat lock"></label>
  <label class="field"><span>Series</span><select id="ns"><option value="">None</option>${D.series.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label>
  <label class="field"><span>Brief</span><textarea id="nb" rows="5" placeholder="Topic, facts or links to use, anything to avoid."></textarea></label>
  <div class="actions"><button class="btn pri" id="ngo">Create</button><button class="btn" id="nclaude">Create and ask Claude to write it</button></div></div>`;
  let F = 'faceless'; $('#nf').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; F = b.dataset.f; $$('#nf .fmt').forEach(x => x.setAttribute('aria-pressed', x === b)); };
  $('#drawer [data-x]').onclick = () => openPanel(false);
  const make = ask => { const t = $('#nt').value.trim(); if (!t) return toast('Give it a title'); let code;
    save('jobs', J => { code = 'J-' + String(Math.max(0, ...Object.keys(J).map(c => parseInt(c.replace(/\D/g, '')) || 0)) + 1).padStart(4, '0'); J[code] = {code, title: t, format: F, series: $('#ns').value || null, brief: $('#nb').value, stage: 'idea', status: 'draft', created: now(), updated: now(), outputs: [], files: [], log: [{at: now(), by: 'you', msg: 'Created on the site'}]}; return J; }, 'new job ' + t)
      .then(() => { logAct('note', 'New job ' + code + ': ' + t, '', code); toast(code + ' created'); openPanel(false); if (ask) sendInbox('ask', `Write the script for ${code} "${t}" in my format, check the facts, and save it to the job.`, {job: code}).catch(() => {}); }, fail); };
  $('#ngo').onclick = () => make(false); $('#nclaude').onclick = () => make(true);
  openPanel(true);
};

/* ---------- boot + live refresh ---------- */
renderSync(); loadAll();
setInterval(() => { if (!document.hidden) loadAll(true); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && (!lastSync || Date.now() - lastSync > 20000)) loadAll(true); });
})();
