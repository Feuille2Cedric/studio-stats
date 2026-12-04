const $ = id => document.getElementById(id);
const defaults = [{ name:'Feuille2Cedric', color:'#ac98ff', initials:'FC' }, { name:'Histoire2Cinema', color:'#60e0b0', initials:'HC' }];
const palette = [['Violet','#ac98ff'],['Vert','#60e0b0'],['Or','#f9d38c'],['Bleu','#92b7ff'],['Rose','#ffadce'],['Corail','#ffb19a']];
const cleanHandle = value => String(value ?? '').trim().replace(/^@/,'');
const validHandle = value => /^[a-z0-9_][a-z0-9._]{0,23}$/i.test(value) && !value.endsWith('.');
let profiles = [...defaults];
const labels = { vues: 'Vues', abonnes: 'Abonnés', jaime: 'J’aime', videos: 'Vidéos', gain24h: 'Vues en 24 h', partages: 'Partages', commentaires: 'Commentaires', favoris: 'Favoris', engagement: 'Engagement' };
const totals = ['vues', 'abonnes', 'jaime', 'videos', 'gain24h', 'partages'];
const videoFields = ['vues', 'gain24h', 'jaime', 'commentaires', 'partages', 'favoris'];
const csvFields = ['type', 'compte', 'date', 'id_video', 'titre', 'abonnes', 'vues', 'jaime', 'videos', 'gain24h', 'commentaires', 'partages', 'favoris', 'publie_le'];
const storeKey = 'studio-stats-v1';
const format = new Intl.NumberFormat('fr-FR');
const compact = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });
const humanDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' });
const publicationDate = new Intl.DateTimeFormat('fr-CA', { timeZone:'Europe/Paris', year:'numeric', month:'2-digit', day:'2-digit' });
const number = value => value == null ? '—' : format.format(value);
const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
const day = 86400000;
const iso = value => new Date(value).toISOString().slice(0, 10);
const today = () => publicationDate.format(new Date());
const key = row => JSON.stringify([row.type, row.compte, row.date, row.id_video || '']);
const byDate = (a, b) => a.date.localeCompare(b.date);
const option = (value, label) => '<option value="' + esc(value) + '">' + esc(label) + '</option>';
const local = () => JSON.parse(localStorage.getItem(storeKey) || 'null');
let saved, preference, storageError;
try {
  const data = local();
  saved = Array.isArray(data?.rows) ? data.rows : [];
  preference = data?.mode;
  loadProfiles(data);
} catch {
  saved = [];
  storageError = 'Le stockage de ce navigateur est indisponible.';
}
let demo = preference ? preference === 'demo' : !saved.length;
let account = '';
let range = 30;
let historyLimit = 8;
const initialVideoLimit = 6;
let videoLimit = initialVideoLimit;
let toastTimer;
let targets = [];
let currentVideo;

const demoRows = [];
const demoNames = [['Le film en quatre images #1', 'Le film en quatre images #2', 'Le quiz de minuit'], ['Les secrets d’un tournage', 'Une cascade inattendue', 'Le décor impossible']];
defaults.forEach(({ name:compte }, i) => {
  let vues = [18000, 3800][i], jaime = [1000, 220][i], abonnes = [470, 95][i];
  for (let d = 89; d >= 0; d--) {
    const date = iso(Date.parse(today()) - d * day);
    const wave = ((89 - d) % 30) / 30;
    const gain24h = Math.round((i ? 145 : 390) + Math.sin(d * 1.05) * 90 + wave * (i ? 260 : 550) + ((d * (i + 11)) % 49));
    vues += gain24h;
    jaime += Math.round(gain24h * .045);
    abonnes += Math.round(gain24h / 120);
    demoRows.push({ type:'compte', compte, date, vues, jaime, abonnes, gain24h, videos: 10 + Math.floor((90 - d) / (i + 3)), partages: Math.round(vues * .008) });
  }
  demoNames[i].forEach((titre, v) => {
    const vues = (3 - v) * (i ? 1100 : 3600) + v * 129;
    const publie_le = Math.floor((Date.parse(today()) - [50, 12, 2][v] * day) / 1000);
    demoRows.push({ type:'video', compte, titre, id_video:String(v + 1), date:today(), publie_le, vues, gain24h:Math.round(vues / 9), jaime:Math.round(vues * .075), commentaires:19 - v * 5, partages:46 - v * 11, favoris:38 - v * 9 });
  });
});

function message(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5500);
}

function loadProfiles(data) {
  const entries = Array.isArray(data?.profiles) ? data.profiles : [];
  profiles = [...defaults];
  for (const entry of entries) {
    if (!validHandle(entry?.name) || profiles.some(profile => profile.name.toLowerCase() === entry.name.toLowerCase())) continue;
    const color = palette.some(([,hex]) => hex === entry.color) ? entry.color : palette[profiles.length % palette.length][1];
    profiles.push({ name:entry.name, color, initials:entry.name.slice(0,2).toUpperCase() });
  }
}

function profileFor(name) {
  return profiles.find(profile => profile.name === name);
}

function accountLabel(name, prefix = '') {
  const {color} = profileFor(name) || defaults[0];
  return '<span class="account-mark" style="--account:' + color + '"><i class="account-dot" aria-hidden="true"></i>' + esc(prefix + name) + '</span>';
}

function save(rows, mode = 'real', preserve = true, extraProfiles = []) {
  const state = local();
  const current = new Map((state?.rows || []).map(row => [key(row), row]));
  loadProfiles(state);
  for (const profile of extraProfiles) {
    if (!profiles.some(item => item.name.toLowerCase() === profile.name.toLowerCase())) profiles.push(profile);
  }
  for (const row of rows) {
    const id = key(row);
    const previous = current.get(id);
    const keepTikTok = previous?.source === 'tiktok' && row.source !== 'tiktok';
    const values = keepTikTok ? { ...row, ...previous } : { ...previous, ...row };
    current.set(id, preserve ? values : row);
  }
  const updated = [...current.values()];
  localStorage.setItem(storeKey, JSON.stringify({ rows:updated, mode, profiles:profiles.slice(defaults.length) }));
  saved = updated;
  demo = mode === 'demo';
  render();
}

function dataset() {
  return (demo ? demoRows : saved).filter(row => !account || row.compte === account).sort(byDate);
}

function statsPeriod(rows) {
  const dates = rows.filter(row => row.type === 'compte').map(row => row.date);
  const last = dates.at(-1) || today();
  const first = range ? iso(Date.parse(last) - (range - 1) * day) : dates[0] || last;
  return { first, last };
}

function latest(group, field, until) {
  return group.findLast(row => row.date <= until && row[field] != null);
}

function coverage(row) {
  const count = number(row.videos_recuperees);
  const declared = row.videos == null ? '' : ' · ' + number(row.videos) + ' publiées selon le profil';
  return count + ' vidéos renvoyées par TikTok' + declared;
}

function statistics(rows, { first, last }) {
  const active = account ? [account] : profiles.map(profile => profile.name);
  const groups = active.map(name => rows.filter(row => row.compte === name && row.type === 'compte'));
  const before = iso(Date.parse(first) - day);
  const cards = [['vues','▥',''], ['abonnes','♙','green'], ['jaime','♡','orange'], ['videos','▷','blue']];
  if (account) cards.push(['gain24h', '◷', ''], ['partages', '↗', 'green']);
  return cards.map(([field, icon, color]) => {
    const current = groups.map(group => latest(group, field, last));
    const comparable = current.flatMap((row, i) => {
      const base = row && latest(groups[i].filter(item => item.source === row.source), field, before);
      return row && base && row.date >= first ? [row[field] - base[field]] : [];
    });
    const present = current.filter(Boolean);
    const value = present.length ? present.reduce((sum, row) => sum + row[field], 0) : null;
    const delta = comparable.reduce((sum, change) => sum + change, 0);
    const hasDelta = range && !['gain24h'].includes(field) && present.length === comparable.length && comparable.length > 0;
    let detail = value == null ? 'Aucun total relevé' : 'Dernier total connu';
    const fromTikTok = present.length > 0 && present.every(row => row.source === 'tiktok');
    let title = labels[field];
    if (fromTikTok && field === 'vues') {
      title = 'Vues des vidéos relevées';
      detail = present.length === 1 ? coverage(present[0]) : number(present.reduce((sum,row) => sum + row.videos_recuperees, 0)) + ' vidéos renvoyées par TikTok';
    }
    if (fromTikTok && ['abonnes','jaime','videos'].includes(field)) {
      if (field === 'abonnes') title = 'Abonnés TikTok';
      if (field === 'videos') title = 'Publications du profil';
      detail = present.length === 1 ? 'Profil TikTok · ' + fullDate.format(new Date(present[0].date)) : 'Compteurs des profils TikTok';
    }
    if (field === 'abonnes' && value == null && groups.some(group => group.some(row => row.source === 'tiktok'))) detail = 'Compteur absent du relevé TikTok';
    if (field === 'gain24h' && value != null) detail = 'Dernier relevé disponible';
    if (present.length && present.length < active.length) detail += ' · ' + present.length + '/' + active.length + ' compte';
    const change = hasDelta ? '<span class="trend' + (delta < 0 ? ' down' : '') + '">' + (delta > 0 ? '+' : '') + number(delta) + '</span> sur la période · ' : '';
    return '<article class="card"><div class="metric"><span class="chip ' + color + '" aria-hidden="true">' + icon + '</span>' + title + '</div><div class="metric-value">' + number(value) + '</div><div class="sub">' + change + detail + '</div></article>';
  }).join('');
}

function renderHistory(rows, { first, last }) {
  const list = rows.filter(row => row.type === 'compte' && row.date >= first && row.date <= last).reverse();
  $('history-note').textContent = list.length ? number(list.length) + ' relevé' + (list.length > 1 ? 's' : '') + ' sur la période' : 'Les relevés des comptes apparaîtront ici.';
  $('edit-head').textContent = demo ? '' : 'Action';
  $('rows').innerHTML = list.slice(0, historyLimit).map(row =>
    '<tr><td>' + accountLabel(row.compte) + '</td><td>' + fullDate.format(new Date(row.date)) + '</td>' +
    ['abonnes','vues','jaime','videos','gain24h','partages'].map(field => '<td class="num">' + number(row[field]) + '</td>').join('') +
    '<td>' + editButton(row, 'Modifier') + '</td></tr>').join('') ||
    '<tr><td colspan="9">Aucun relevé sur cette période.</td></tr>';
  $('more').hidden = list.length <= historyLimit;
}

function engagement(row) {
  const interactions = ['jaime','commentaires','partages'].map(field => row[field]);
  if (row.favoris != null) interactions.push(row.favoris);
  return row.vues && interactions.every(value => value != null) ?
    100 * interactions.reduce((sum, value) => sum + value, 0) / row.vues : null;
}

function editButton(row, title) {
  return demo ? '' : '<button type="button" class="btn row-edit" data-edit="' + esc(key(row)) + '">' + title + '</button>';
}

function renderVideos(rows) {
  const latestSync = new Map(rows.filter(row => row.type === 'compte' && row.source === 'tiktok').map(row => [row.compte,row.date]));
  const source = $('video-source');
  const candidates = rows.filter(row => row.type === 'video');
  source.hidden = demo || latestSync.size === 0 || !candidates.some(row => row.source !== 'tiktok');
  const manual = !source.hidden && source.value === 'local';
  const selected = candidates.filter(row => manual ? row.source !== 'tiktok' :
    !latestSync.has(row.compte) || row.source === 'tiktok' && row.date === latestSync.get(row.compte));
  const byVideo = new Map();
  selected.forEach(row => {
    const id = JSON.stringify([row.compte, row.id_video]);
    byVideo.set(id, { ...row, publie_le:row.publie_le ?? byVideo.get(id)?.publie_le, engagement:engagement(row) });
  });
  const sort = $('video-sort').value;
  const period = $('video-period').value;
  const search = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const query = search($('video-search').value.trim());
  const cutoff = iso(Date.parse(today()) - 29 * day);
  const list = [...byVideo.values()].filter(row => {
    if (query && !search(row.titre).includes(query)) return false;
    if (period === 'all') return true;
    if (period === 'undated') return !row.publie_le;
    if (!row.publie_le) return false;
    const recent = publicationDate.format(row.publie_le * 1000) >= cutoff;
    return period === 'recent' ? recent : !recent;
  }).sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1) || (b.publie_le ?? 0) - (a.publie_le ?? 0) || byDate(b, a));
  const mixed = selected.some(row => row.source !== 'tiktok');
  const description = manual ? 'Saisies et imports CSV' : latestSync.size && !mixed ? 'Dernier relevé TikTok' : 'Dernier relevé par vidéo';
  $('videos-note').textContent = list.length ? number(list.length) + (list.length === 1 ? ' vidéo · ' : ' vidéos · ') + description :
    (byVideo.size ? 'Aucune vidéo pour ces filtres.' : 'Ajoute un relevé vidéo ou importe un CSV depuis Outils.');
  $('video-rows').innerHTML = list.slice(0, videoLimit).map(row => {
    const metrics = fields => fields.map(field => {
      const value = row[field];
      const display = field === 'engagement' && value != null ? format.format(Math.round(value * 10) / 10) + ' %' : number(value);
      return '<div><dt>' + labels[field] + '</dt><dd>' + display + '</dd></div>';
    }).join('');
    const history = demo ? '' : '<button type="button" class="btn row-edit" data-video-history="' + esc(key(row)) + '">Historique vidéo</button>';
    const date = row.publie_le ? publicationDate.format(row.publie_le * 1000) : '';
    const published = date ? '<time datetime="' + date + '">' + fullDate.format(new Date(date)) + '</time>' : '<span>Date inconnue</span>';
    const link = row.source === 'tiktok' && /^\d+$/.test(row.id_video) ? '<a target="_blank" rel="noopener" href="https://www.tiktok.com/@' +
      encodeURIComponent(row.compte) + '/video/' + row.id_video + '">Voir sur TikTok <span aria-hidden="true">↗</span></a>' : '';
    const mainMetrics = ['vues', 'gain24h', 'jaime'];
    const detailMetrics = ['commentaires', 'partages', 'favoris', 'engagement'];
    if (detailMetrics.includes(sort)) {
      mainMetrics[2] = sort;
      detailMetrics[detailMetrics.indexOf(sort)] = 'jaime';
    }
    return '<li class="video-card"><div class="video-meta">' + accountLabel(row.compte, '@') + published +
      '</div><h3>' + esc(row.titre) + '</h3><dl class="video-metrics">' + metrics(mainMetrics) +
      '</dl><details class="video-detail"><summary>Plus de chiffres</summary><dl class="video-metrics">' + metrics(detailMetrics) +
      '</dl><p class="sub">Relevé du ' + fullDate.format(new Date(row.date)) + ' · Engagement = interactions disponibles / vues</p></details>' +
      (history || link ? '<div class="video-card-actions">' + history + link + '</div>' : '') + '</li>';
  }).join('');
  $('more-videos').hidden = list.length <= videoLimit;
}

function draw(rows = dataset(), period = statsPeriod(rows)) {
  const canvas = $('chart');
  const field = $('chart-metric').value;
  const active = account ? [profileFor(account)] : profiles;
  const visible = active.filter(profile => profile && (!demo || account || defaults.includes(profile)));
  const groups = visible.map(({name,color}) => ({
    name,
    color:'#' + color.slice(1).match(/.{2}/g).map(channel => Math.round(parseInt(channel, 16) * .63).toString(16).padStart(2, '0')).join(''),
    rows:rows.filter(row => row.type === 'compte' && row.compte === name && row.date >= period.first && row.date <= period.last && row[field] != null)
  }));
  $('chart-note').textContent = 'Relevés du ' + fullDate.format(new Date(period.first)) + ' au ' + fullDate.format(new Date(period.last));
  $('legend').innerHTML = groups.map(({name}) => accountLabel(name)).join('');
  const box = canvas.getBoundingClientRect();
  const ctx = canvas.getContext('2d');
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(box.width * scale);
  canvas.height = Math.round(box.height * scale);
  ctx.scale(scale, scale);
  const values = groups.flatMap(group => group.rows.map(row => row[field]));
  targets = [];
  $('tooltip').hidden = true;
  $('chart-empty').hidden = Boolean(values.length);
  $('chart-empty').textContent = 'Aucun relevé pour cet indicateur sur la période.';
  canvas.setAttribute('aria-label', labels[field] + ' par date. Les valeurs sont disponibles dans l’historique.');
  if (!values.length) return;
  const max = Math.max(...values, 1);
  const power = 10 ** Math.floor(Math.log10(max / 4));
  const step = Math.ceil(max / 4 / power) * power;
  const left = 54, right = Math.max(left + 1, box.width - 35), top = 12, bottom = box.height - 28;
  const first = Date.parse(period.first), span = Date.parse(period.last) - first;
  const x = t => span ? left + (t - first) / span * (right - left) : (left + right) / 2;
  const y = v => bottom - v / (4 * step) * (bottom - top);
  ctx.font = '12px system-ui';
  ctx.fillStyle = '#625e73';
  ctx.strokeStyle = '#e6e2eb';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const height = y(i * step);
    ctx.fillText(compact.format(i * step), left - 11, height + 4);
    ctx.beginPath();
    ctx.moveTo(left, height);
    ctx.lineTo(right, height);
    ctx.stroke();
  }
  const ticks = Math.min(box.width < 475 ? 3 : 6, Math.round(span / day) + 1);
  ctx.textAlign = 'center';
  for (let i = 0; i < ticks; i++) {
    const date = first + Math.round((span / day) * i / Math.max(1, ticks - 1)) * day;
    ctx.fillText(humanDate.format(date), x(date), bottom + 21);
  }
  for (const group of groups) {
    if (!group.rows.length) continue;
    const points = group.rows.map(row => ({ x:x(Date.parse(row.date)), y:y(row[field]), date:row.date, value:row[field], name:group.name }));
    targets.push(...points);
    ctx.beginPath();
    points.forEach((point, i) => i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    if (points.length > 1) {
      ctx.lineTo(points.at(-1).x, bottom);
      ctx.lineTo(points[0].x, bottom);
      ctx.closePath();
      const gradient = ctx.createLinearGradient(0, top, 0, bottom);
      gradient.addColorStop(0, group.color + '42');
      gradient.addColorStop(1, group.color + '05');
      ctx.fillStyle = gradient;
      ctx.fill();
    }
    ctx.beginPath();
    points.forEach((point, i) => i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.strokeStyle = group.color;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    if (points.length <= 31) {
      ctx.fillStyle = group.color;
      for (const point of points) {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function render() {
  const rows = dataset(), period = statsPeriod(rows);
  $('page-title').textContent = account ? '@' + account : 'Vue d’ensemble';
  const tracked = rows.filter(row => row.type === 'compte' && row.source === 'tiktok');
  $('subtitle').textContent = account && tracked.length ? coverage(tracked.at(-1)) + '.' :
    account ? 'Relevés et performances des vidéos.' : 'Les chiffres de tes comptes TikTok au même endroit.';
  if ($('accounts').childElementCount !== profiles.length + 1) {
    $('accounts').innerHTML = [{ name:'', color:'#ac98ff', initials:'▦' }, ...profiles].map(({name,color,initials}) =>
      '<button class="account" data-account="' + esc(name) + '"><span aria-hidden="true" class="avatar" style="color:' + color + '">' + esc(initials) + '</span><span>' + esc(name || 'Tous les comptes') + '</span></button>').join('');
  }
  $('accounts').querySelectorAll('[data-account]').forEach(button => button.setAttribute('aria-pressed', button.dataset.account === account));
  $('account-strip').hidden = Boolean(account);
  $('account-strip').innerHTML = account ? '' : profiles.map(({name,color}) => {
    const history = rows.filter(row => row.type === 'compte' && row.compte === name);
    const views = latest(history, 'vues', period.last);
    const followers = latest(history, 'abonnes', period.last);
    const summary = [views && number(views.vues) + ' vues', followers && number(followers.abonnes) + ' abonnés'].filter(Boolean).join(' · ');
    return '<button class="account-tile" data-account="' + esc(name) + '" style="--account:' + color + '"><strong>@' + esc(name) + '</strong><small>' + (summary || 'Aucun total relevé') + '</small></button>';
  }).join('');
  document.querySelectorAll('[data-range]').forEach(button => button.setAttribute('aria-pressed', Number(button.dataset.range) === range));
  $('demo-message').textContent = demo ? 'Mode démo · Chiffres fictifs' : tracked.length ?
    'Dernier relevé TikTok le ' + fullDate.format(new Date(tracked.at(-1).date)) : 'Relevés enregistrés dans ce navigateur';
  $('demo-toggle').textContent = demo ? 'Mes données' : 'Voir la démo';
  $('export').disabled = !saved.length;
  $('stats').innerHTML = statistics(rows, period);
  renderHistory(rows, period);
  renderVideos(rows);
  draw(rows, period);
}

function validated(input, line = '') {
  const fail = text => { throw new Error(line + text); };
  const type = input.type;
  if (!['compte','video'].includes(type)) fail('Type attendu : « compte » ou « video ».');
  const compte = profiles.find(profile => profile.name.toLowerCase() === cleanHandle(input.compte).toLowerCase())?.name;
  if (!compte) fail('Compte inconnu.');
  const date = input.date || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || iso(Date.parse(date)) !== date || date > today()) fail('Date invalide ou future.');
  const row = { type, compte, date };
  const fields = type === 'compte' ? totals : videoFields;
  if (type === 'video') {
    row.titre = String(input.titre || '').trim();
    row.id_video = String(input.id_video || '').trim();
    if (!row.titre || row.titre.length > 160 || !row.id_video || row.id_video.length > 100) fail('Renseigne un titre et un identifiant vidéo valides.');
    const published = input.publication ? Date.parse(input.publication) / 1000 : Number(input.publie_le);
    if (Number.isSafeInteger(published) && published > 0 && published <= Math.floor(Date.now() / 1000)) row.publie_le = published;
  }
  for (const field of fields) {
    const value = String(input[field] ?? '').replace(/[\s\u202f\u00a0]/g, '');
    if (!value) continue;
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) fail('« ' + labels[field] + ' » doit être un entier positif ou nul.');
    row[field] = Number(value);
  }
  if (input.source === 'tiktok') {
    row.source = 'tiktok';
    if (type === 'compte' && Number.isSafeInteger(input.videos_recuperees) && input.videos_recuperees >= 0) row.videos_recuperees = input.videos_recuperees;
  }
  if (fields.every(field => row[field] == null)) fail('Renseigne au moins un chiffre.');
  return row;
}

function parseCsv(source) {
  source = source.replace(/^\ufeff/, '').trim();
  const firstLine = source.split(/\r?\n/, 1)[0];
  const separator = firstLine.includes(';') ? ';' : ',';
  const rows = [];
  let row = [], field = '', quoted = false, closed = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else field += char;
    } else if (char === separator || char === '\n' || char === '\r') {
      row.push(field.trim());
      field = '';
      closed = false;
      if (char !== separator) {
        rows.push(row);
        row = [];
        if (char === '\r' && source[i + 1] === '\n') i++;
      }
    } else if (char === '"' && !field && !closed) {
      quoted = true;
    } else if (char === '"' || (closed && char.trim())) {
      throw new Error('Guillemets incorrects dans le CSV.');
    } else field += char;
  }
  if (quoted) throw new Error('Guillemets non fermés dans le CSV.');
  rows.push([...row, field.trim()]);
  const header = rows.shift().map(name => name.toLowerCase());
  if (!['type','compte','date'].every(name => header.includes(name)) || new Set(header).size !== header.length) {
    throw new Error('Colonnes CSV incorrectes. Pars du modèle fourni.');
  }
  const parsed = rows.flatMap((cells, i) => {
    if (!cells.some(Boolean)) return [];
    const line = 'Ligne ' + (i + 2) + ' · ';
    if (cells.length !== header.length) throw new Error(line + 'nombre de colonnes incorrect.');
    return [validated(Object.fromEntries(header.map((name, j) => [name, cells[j]])), line)];
  });
  if (!parsed.length) throw new Error('Aucun relevé à importer.');
  return parsed;
}

function download(rows, filename) {
  const cell = value => {
    const text = String(value ?? '');
    return '"' + text.replaceAll('"','""') + '"';
  };
  const csv = [csvFields.join(';'), ...rows.map(row => csvFields.map(field => cell(row[field])).join(';'))].join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type:'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openEntry(type, row) {
  const isVideo = type === 'video';
  const form = $(isVideo ? 'video-form' : 'entry-form');
  form.reset();
  $(isVideo ? 'video-error' : 'entry-error').hidden = true;
  form.elements.compte.innerHTML = profiles.map(({name}) => option(name,name)).join('');
  form.elements.compte.value = row?.compte || account || defaults[0].name;
  form.elements.date.max = today();
  form.elements.date.value = row?.date || today();
  if (isVideo) {
    form.elements.publication.max = today();
    form.elements.publication.value = row?.publie_le ? publicationDate.format(row.publie_le * 1000) : '';
  }
  if (row) for (const [field, value] of Object.entries(row)) {
    if (form.elements.namedItem(field)) form.elements.namedItem(field).value = value;
  }
  ['date','compte',...(isVideo ? ['id_video'] : [])].forEach(field => form.elements[field].disabled = Boolean(row));
  $(isVideo ? 'video-title' : 'entry-title').textContent = row ? (isVideo ? 'Modifier le relevé vidéo' : 'Modifier le relevé') : (isVideo ? 'Relevé vidéo' : 'Nouveau relevé');
  $(isVideo ? 'video-dialog' : 'entry').showModal();
}

function openVideoHistory(row) {
  currentVideo = row;
  $('video-history-title').textContent = row.titre;
  $('video-history-account').textContent = row.compte;
  const history = saved.filter(item => item.type === 'video' && item.compte === row.compte && item.id_video === row.id_video).sort(byDate).reverse();
  $('video-history-rows').innerHTML = history.map(item =>
    '<tr><td>' + fullDate.format(new Date(item.date)) + '</td>' +
    videoFields.map(field => '<td class="num">' + number(item[field]) + '</td>').join('') +
    '<td>' + editButton(item, 'Modifier') + '</td></tr>').join('');
  $('video-history').showModal();
}

$('video-repeat').addEventListener('click', () => {
  $('video-history').close();
  openEntry('video');
  const form = $('video-form');
  for (const field of ['compte','id_video','titre']) form.elements[field].value = currentVideo[field];
  if (currentVideo.publie_le) form.elements.publication.value = publicationDate.format(currentVideo.publie_le * 1000);
});

for (const [formId, type, dialogId, errorId] of [['entry-form','compte','entry','entry-error'], ['video-form','video','video-dialog','video-error']]) {
  const form = $(formId);
  form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      const data = Object.fromEntries([...form.elements].filter(control => control.name).map(control => [control.name,control.value]));
      save([validated({ ...data, type })], 'real', !form.elements.date.disabled);
      $(dialogId).close();
      message('Relevé enregistré.');
    } catch (error) {
      $(errorId).textContent = error.message;
      $(errorId).hidden = false;
    }
  });
}

$('account-color').innerHTML = palette.map(([label,hex]) => option(hex,label)).join('');
$('add-account').addEventListener('click', () => {
  $('account-form').reset();
  $('account-error').hidden = true;
  $('account-color').value = palette.find(([,hex]) => !profiles.some(profile => profile.color === hex))?.[1] || palette[0][1];
  $('account-dialog').showModal();
});
$('account-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const name = cleanHandle(form.elements.handle.value);
  try {
    if (!validHandle(name)) throw new Error('Saisis un nom TikTok de 1 à 24 caractères, sans espaces.');
    const color = form.elements.color.value;
    if (profiles.some(item => item.name.toLowerCase() === name.toLowerCase())) throw new Error('Ce compte est déjà suivi.');
    save([], 'real', true, [{ name, color, initials:name.slice(0,2).toUpperCase() }]);
    selectAccount(name);
    $('account-dialog').close();
    message('Compte ajouté.');
  } catch (error) {
    $('account-error').textContent = error.message;
    $('account-error').hidden = false;
  }
});
$('ranges').innerHTML = [[7,'7 j'],[30,'30 j'],[90,'90 j'],[0,'Tout']].map(([value,label]) => '<button data-range="' + value + '">' + label + '</button>').join('');
$('chart-metric').innerHTML = totals.map(field => option(field, labels[field])).join('');
$('video-sort').innerHTML = option('publie_le', 'Plus récentes d’abord') + [...videoFields,'engagement'].map(field => option(field, 'Par ' + labels[field].toLowerCase())).join('');
function selectAccount(name) {
  account = name;
  historyLimit = 8;
  videoLimit = initialVideoLimit;
  render();
}
for (const id of ['accounts','account-strip']) $(id).addEventListener('click', event => {
  const button = event.target.closest('[data-account]');
  if (button) selectAccount(button.dataset.account);
});
$('ranges').addEventListener('click', event => {
  const button = event.target.closest('[data-range]');
  if (!button) return;
  range = Number(button.dataset.range);
  historyLimit = 8;
  render();
});
$('chart-metric').addEventListener('change', () => draw());
for (const id of ['video-sort','video-source','video-period','video-search']) {
  $(id).addEventListener(id === 'video-search' ? 'input' : 'change', () => {
    videoLimit = initialVideoLimit;
    renderVideos(dataset());
  });
}
$('more').addEventListener('click', () => { historyLimit += 20; const rows = dataset(); renderHistory(rows, statsPeriod(rows)); });
$('more-videos').addEventListener('click', () => { videoLimit += 20; renderVideos(dataset()); });
$('demo-toggle').addEventListener('click', () => {
  try { save([], demo ? 'real' : 'demo'); }
  catch (error) { message(error.message); }
});
$('add').addEventListener('click', () => openEntry('compte'));
$('add-video').addEventListener('click', () => openEntry('video'));
const toolMenu = $('tool-menu');
toolMenu.addEventListener('click', event => { if (event.target.closest('button')) toolMenu.open = false; });
document.addEventListener('click', event => { if (!toolMenu.contains(event.target)) toolMenu.open = false; });
toolMenu.addEventListener('keydown', event => {
  if (event.key === 'Escape' && toolMenu.open) {
    toolMenu.open = false;
    toolMenu.querySelector('summary').focus();
  }
});
document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
document.addEventListener('click', event => {
  const button = event.target.closest('[data-edit],[data-video-history]');
  if (!button) return;
  const row = saved.find(record => key(record) === (button.dataset.edit || button.dataset.videoHistory));
  if (!row) return;
  if (button.dataset.videoHistory) openVideoHistory(row);
  else {
    if ($('video-history').open) $('video-history').close();
    openEntry(row.type, row);
  }
});
$('import').addEventListener('click', () => {
  $('csv-form').reset();
  $('csv-error').hidden = true;
  $('csv-dialog').showModal();
});
$('csv-form').addEventListener('submit', async event => {
  event.preventDefault();
  $('load').disabled = true;
  try {
    const file = $('csv-file').files[0];
    if (file.size > 5_000_000) throw new Error('Le fichier dépasse 5 Mo.');
    const imported = parseCsv(await file.text());
    save(imported);
    $('csv-dialog').close();
    message(number(imported.length) + (imported.length > 1 ? ' lignes importées.' : ' ligne importée.'));
  } catch (error) {
    $('csv-error').textContent = error.message;
    $('csv-error').hidden = false;
  } finally { $('load').disabled = false; }
});
$('template').addEventListener('click', () => download([], 'studio-stats-modele.csv'));
$('export').addEventListener('click', () => download([...saved].sort(byDate), 'studio-stats-releves.csv'));

const syncSessionKey = 'studio-tiktok-sync-session';
const syncDeviceKey = 'studio-tiktok-read-device';
const syncEndpoint = 'https://zmfzabvksguzbejyftey.supabase.co/functions/v1/tiktok-sync';
const syncInterval = 5 * 60 * 1000;
const syncClock = new Intl.DateTimeFormat('fr-FR', { timeZone:'Europe/Paris', hour:'2-digit', minute:'2-digit' });
const syncForm = $('sync-form');
const syncStatus = $('sync-status');
let lastSyncAttempt = 0;
let syncAccounts = null;
let syncDates = new Map();
let syncBusy = false;
let syncManaging = false;
let deviceToken = null;
let syncSession;
let sharedSession = null;
let sharedAccess = null;
const inviteFromLocation = () => new URLSearchParams(location.hash.slice(1)).get('association');
let sharedInvite = inviteFromLocation();
let activationMode = Boolean(sharedInvite || new URLSearchParams(location.search).has('activation'));
const authConfig = window.PERSONAL_SYNC_CONFIG;
const sharedAuth = authConfig && window.supabase?.createClient(authConfig.url, authConfig.key, {
  auth:{ storageKey:'personal-app-auth', persistSession:true, autoRefreshToken:true, detectSessionInUrl:false },
}).auth;
try { syncSession = JSON.parse(sessionStorage.getItem(syncSessionKey) || 'null'); } catch { syncSession = null; }
try { deviceToken = localStorage.getItem(syncDeviceKey); } catch { /* The browser may block persistent storage. */ }
if (!syncSession && deviceToken) syncSession = { deviceToken };

function updateSyncControls() {
  const admin = Boolean(syncSession?.secret);
  const readsOnly = Boolean(syncSession?.deviceToken || sharedAccess);
  const manage = !activationMode && (admin || syncManaging || !sharedAuth);
  const needsKey = !admin && manage;
  syncForm.elements.secret.required = needsKey;
  $('sync-secret-field').hidden = $('sync-key-help').hidden = !needsKey;
  for (const id of ['sync-account','sync-expected','sync-connect']) $(id).hidden = !manage;
  syncForm.querySelector('label[for="sync-account"]').hidden = !manage;
  $('sync-device-info').hidden = $('sync-forget').hidden = !deviceToken;
  $('sync-shared-info').hidden = !sharedSession;
  $('sync-shared-info').textContent = sharedAccess ? 'Connecté avec ton compte Mes Apps.' : sharedInvite && sharedSession ?
    'Ce lien associera Studio Stats au compte Mes Apps ' + sharedSession.email + '.' :
    sharedAccess === false ? 'La première association nécessite un lien d’activation.' : 'Vérification de la connexion Mes Apps…';
  $('sync-shared-sign-in').hidden = !sharedAuth || Boolean(sharedSession) || activationMode && !sharedInvite;
  $('sync-manage').hidden = manage || activationMode;
  $('sync-activation-help').hidden = !activationMode || Boolean(sharedInvite);
  $('sync-manage').textContent = !readsOnly && !sharedSession ? 'J’ai une clé de synchronisation' : 'Administrer les comptes';
  $('sync-remember').hidden = !manage || Boolean(deviceToken);
  $('sync-link').hidden = !manage || !sharedSession || sharedAccess === true;
  $('sync-invite').hidden = !manage || sharedAccess === true;
  $('sync-claim').hidden = !sharedInvite || !sharedSession;
  $('sync-refresh').hidden = !manage && !readsOnly;
  $('sync-refresh').textContent = readsOnly && !syncManaging ? 'Charger les relevés' : 'Actualiser les relevés';
  for (const id of ['sync-connect','sync-refresh','sync-remember','sync-forget','sync-manage','sync-link','sync-invite','sync-claim']) $(id).disabled = syncBusy;
}

function chooseSyncAccount(preferred) {
  const select = $('sync-account');
  select.innerHTML = profiles.map(({name}) => option(name,'@' + name)).join('');
  const unconnected = profiles.find(profile => !syncAccounts?.has(profile.name.toLowerCase()));
  select.value = profileFor(preferred)?.name || unconnected?.name || defaults[0].name;
  updateSyncAccount();
}

function updateSyncAccount() {
  const name = $('sync-account').value;
  const attached = syncAccounts?.has(name.toLowerCase());
  $('sync-connect').textContent = attached ? 'Réautoriser @' + name : 'Autoriser @' + name;
  $('sync-expected').textContent = 'Sur TikTok, vérifie que le compte affiché est @' + name + '.';
}

function renderSyncProfiles() {
  $('sync-profiles').innerHTML = profiles.map(({name}) => {
    const handle = name.toLowerCase();
    const entry = syncAccounts?.get(handle);
    const date = syncDates.get(handle);
    const status = syncAccounts === null ? 'À vérifier' : !entry ? 'Autorisation requise' : entry.last_error ||
      (date ? 'Dernier relevé le ' + fullDate.format(new Date(date)) : 'Autorisé · relevé en attente');
    return '<li>' + accountLabel(name, '@') + '<span class="sub">' + esc(status) + '</span></li>';
  }).join('');
}

function saveSyncSession(session) {
  if (session?.secret) sessionStorage.setItem(syncSessionKey, JSON.stringify(session));
  else sessionStorage.removeItem(syncSessionKey);
  syncSession = session;
  syncManaging = false;
  syncForm.elements.secret.value = '';
  updateSyncControls();
}

async function syncRequest(session, path, body) {
  const headers = { Authorization:'Bearer ' + (session.secret || session.deviceToken || session.accessToken) };
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(syncEndpoint + path, { method:body ? 'POST' : 'GET', headers, body:body ? JSON.stringify(body) : undefined });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    if (response.status === 401) {
      if (session.accessToken && session === sharedSession) sharedAccess = false;
      if (session.deviceToken && session.deviceToken === deviceToken) {
        localStorage.removeItem(syncDeviceKey);
        deviceToken = null;
      }
      if (session.secret && session.secret === syncSession?.secret) {
        sessionStorage.removeItem(syncSessionKey);
        syncSession = deviceToken ? { deviceToken } : null;
      } else if (session.deviceToken && session.deviceToken === syncSession?.deviceToken) {
        syncSession = null;
      }
      updateSyncControls();
    }
    throw new Error(result?.error || 'Serveur de relevés indisponible.');
  }
  return result;
}

async function refreshSync(session, runPath = '') {
  lastSyncAttempt = Date.now();
  if (runPath) await syncRequest(session, runPath, {});
  const data = await syncRequest(session, '/records');
  if (session === sharedSession) sharedAccess = true;
  const newProfiles = [];
  for (const {username} of data.accounts) {
    if (!validHandle(username) || profiles.some(profile => profile.name.toLowerCase() === username.toLowerCase())) continue;
    const color = palette.find(([,hex]) => !profiles.some(profile => profile.color === hex))?.[1] || palette[0][1];
    const profile = { name:username, color, initials:username.slice(0,2).toUpperCase() };
    profiles.push(profile);
    newProfiles.push(profile);
  }
  try {
    const counts = new Map();
    const snapshotKey = row => JSON.stringify([row.compte,row.date]);
    for (const row of data.rows) {
      if (row.type === 'video') counts.set(snapshotKey(row), (counts.get(snapshotKey(row)) || 0) + 1);
    }
    const rows = data.rows.map(row => validated({ ...row, source:'tiktok', videos_recuperees:counts.get(snapshotKey(row)) || 0 }));
    const existing = new Map(saved.map(row => [key(row),row]));
    const changed = rows.filter(row => {
      const previous = existing.get(key(row));
      return !previous || Object.entries(row).some(([field,value]) => previous[field] !== value);
    });
    const mode = demo && !runPath && saved.length ? 'demo' : 'real';
    if (changed.length || newProfiles.length || (demo && mode === 'real' && rows.length)) save(changed, mode, true, newProfiles);
    syncAccounts = new Map(data.accounts.map(entry => [entry.username.toLowerCase(), entry]));
    syncDates = new Map();
    for (const row of rows) {
      const handle = row.compte.toLowerCase();
      if (row.date > (syncDates.get(handle) || '')) syncDates.set(handle, row.date);
    }
    renderSyncProfiles();
    const selection = $('sync-account').value;
    chooseSyncAccount(runPath ? '' : selection);
    const failures = data.accounts.filter(entry => entry.last_error);
    syncStatus.textContent = failures.length ? 'Collecte incomplète. Consulte l’état de chaque compte.' :
      rows.length ? 'Relevés actualisés.' : syncAccounts.size ? 'Les premiers relevés sont en attente.' : 'Sélectionne un compte pour commencer.';
    const message = 'Dernière vérification à ' + syncClock.format(new Date()) + ' (heure de Paris)';
    $('sync-read-status').textContent = message + (failures.length ? ' · Collecte incomplète' : '') + '.';
    $('sync-read-status').hidden = false;
  } catch (error) {
    loadProfiles(local());
    throw error;
  }
}

function refreshAutomatically(runPath = '') {
  if (activationMode) return;
  const session = syncSession?.secret ? syncSession :
    (sharedSession && sharedAccess !== false ? sharedSession : syncSession);
  if (!session || syncBusy || document.hidden && !runPath) return;
  if (!runPath && Date.now() - lastSyncAttempt < syncInterval) return;
  syncBusy = true;
  updateSyncControls();
  refreshSync(session, runPath).then(() => {
    if (session.secret) saveSyncSession(session);
  }).catch(error => {
    const needsLink = session === sharedSession && sharedAccess === false;
    syncStatus.textContent = needsLink ? '' : error.message;
    $('sync-read-status').textContent = needsLink ? 'Compte Mes Apps à associer dans Synchronisation.' :
      'Vérification indisponible · Derniers relevés conservés.';
    $('sync-read-status').hidden = false;
  }).finally(() => {
    syncBusy = false;
    updateSyncControls();
    if (session === sharedSession && sharedAccess === false && syncSession?.deviceToken) {
      lastSyncAttempt = 0;
      refreshAutomatically();
    }
  });
}

sharedAuth?.onAuthStateChange((_, session) => {
  const accessToken = session?.access_token;
  if (accessToken === sharedSession?.accessToken) return;
  sharedSession = accessToken ? { accessToken, email:session.user?.email || 'actuellement connecté' } : null;
  sharedAccess = null;
  lastSyncAttempt = 0;
  updateSyncControls();
  refreshAutomatically();
});

$('sync-open').addEventListener('click', () => {
  updateSyncControls();
  renderSyncProfiles();
  chooseSyncAccount(syncSession?.pending || account);
  if (!$('sync-dialog').open) $('sync-dialog').showModal();
});
$('sync-account').addEventListener('change', updateSyncAccount);
$('sync-claim').addEventListener('click', async () => {
  if (syncBusy || !sharedSession || !sharedInvite) return;
  syncBusy = true;
  updateSyncControls();
  syncStatus.textContent = 'Association en cours…';
  try {
    await syncRequest(sharedSession, '/sso/claim', { invitation:sharedInvite });
    sharedInvite = null;
    activationMode = false;
    syncManaging = false;
    const url = new URL(location.href);
    url.searchParams.delete('activation');
    url.hash = 'synchronisation';
    history.replaceState(null, '', url);
    await refreshSync(sharedSession);
    syncStatus.textContent = 'Compte Mes Apps associé. Tes relevés sont disponibles.';
  } catch (error) { syncStatus.textContent = error.message; }
  finally {
    syncBusy = false;
    updateSyncControls();
  }
});
$('sync-manage').addEventListener('click', () => {
  syncManaging = true;
  updateSyncControls();
  syncForm.elements.secret.focus();
});
$('sync-forget').addEventListener('click', () => {
  localStorage.removeItem(syncDeviceKey);
  sessionStorage.removeItem(syncSessionKey);
  deviceToken = syncSession = null;
  syncManaging = false;
  syncStatus.textContent = 'Accès mémorisé retiré de ce navigateur.';
  updateSyncControls();
});
syncForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (syncBusy) return;
  const action = event.submitter?.value || 'refresh';
  syncBusy = true;
  updateSyncControls();
  syncStatus.textContent = 'Connexion au serveur…';
  try {
    const secret = syncSession?.secret || syncForm.elements.secret.value.trim();
    const session = secret.length >= 32 ? { secret } : syncSession || (sharedAccess && sharedSession);
    if (!session || action !== 'refresh' && !session.secret) throw new Error('Saisis la clé de synchronisation de Studio Stats.');
    if (action === 'invite') {
      const { link } = await syncRequest(session, '/sso/invite', {});
      $('sync-invite-link').value = link;
      $('sync-invite-result').hidden = false;
      syncStatus.textContent = '';
      $('sync-invite-link').select();
    } else if (action === 'link') {
      if (!sharedSession) throw new Error('Connecte-toi à ton compte Mes Apps.');
      await syncRequest(session, '/sso', { accessToken:sharedSession.accessToken });
      await refreshSync(sharedSession);
      saveSyncSession(deviceToken ? { deviceToken } : null);
      syncStatus.textContent = 'Compte Mes Apps associé. Cette connexion fonctionne aussi sur ton téléphone.';
    } else if (action === 'remember') {
      const { token } = await syncRequest(session, '/device', {});
      if (typeof token !== 'string' || !token.startsWith('studio-read-v1.')) throw new Error('Accès appareil inattendu.');
      await refreshSync({ deviceToken:token });
      localStorage.setItem(syncDeviceKey, token);
      deviceToken = token;
      saveSyncSession({ deviceToken });
      syncStatus.textContent = 'Appareil mémorisé.';
    } else if (action === 'connect') {
      const username = $('sync-account').value;
      const {authorize} = await syncRequest(session, '/connect', { username });
      const url = new URL(authorize);
      if (url.origin !== 'https://www.tiktok.com' || url.pathname !== '/v2/auth/authorize/') throw new Error('Adresse d’autorisation TikTok inattendue.');
      url.searchParams.set('disable_auto_auth','1');
      saveSyncSession({ ...session, pending:username });
      location.assign(url.href);
    } else {
      await refreshSync(session, session.secret ? '/run?force=1' : '');
      if (!session.accessToken) saveSyncSession(session);
    }
  } catch (error) { syncStatus.textContent = error.message; }
  finally {
    syncBusy = false;
    updateSyncControls();
  }
});

const resultUrl = new URL(location.href);
window.addEventListener('hashchange', () => {
  const invitation = inviteFromLocation();
  if (!invitation) return;
  sharedInvite = invitation;
  activationMode = true;
  syncManaging = false;
  syncForm.elements.secret.value = '';
  syncStatus.textContent = '';
  $('sync-open').click();
});
const tiktokResult = resultUrl.searchParams.get('tiktok');
if (tiktokResult) {
  resultUrl.searchParams.delete('tiktok');
  history.replaceState(null,'',resultUrl);
}
if (tiktokResult && tiktokResult !== 'ok') {
  syncStatus.textContent = ({
    'autre-compte':'Le compte sélectionné dans TikTok ne correspond pas au compte demandé. Change de compte dans TikTok et réessaie.',
    'droits':'Des permissions de lecture sont manquantes.',
    'en-cours':'Un relevé est en cours. Réessaie dans quelques minutes.',
    'expire':'La demande TikTok a expiré ou a déjà été utilisée. Lance une nouvelle autorisation.',
    'refuse':'L’autorisation a été refusée ou annulée dans TikTok.',
    'retour':'TikTok est revenu sans code d’autorisation.',
    'identifiants':'TikTok a refusé la clé ou le secret de la sandbox dans Supabase.',
    'jeton':'TikTok a refusé l’échange de la demande d’autorisation.',
    'profil':'TikTok n’a pas renvoyé le profil autorisé. Vérifie la permission de lecture du profil.',
    'etat':'La demande d’autorisation n’a pas pu être vérifiée.',
    'stockage':'Le compte autorisé n’a pas pu être enregistré dans Supabase.',
  })[tiktokResult] || 'La connexion TikTok n’a pas abouti.';
  $('sync-open').click();
} else {
  if (tiktokResult === 'ok' || resultUrl.hash === '#synchronisation' || activationMode) $('sync-open').click();
  if (syncSession) {
    const first = tiktokResult === 'ok';
    if (first) syncStatus.textContent = 'Autorisation reçue. Premier relevé en cours…';
    refreshAutomatically(first && syncSession.secret ? '/run' : '');
  }
}
setInterval(() => refreshAutomatically(), syncInterval);
document.addEventListener('visibilitychange', () => refreshAutomatically());
$('chart').addEventListener('pointermove', event => {
  if (!targets.length || event.pointerType === 'touch') return;
  const canvas = $('chart'), tip = $('tooltip');
  const rect = canvas.getBoundingClientRect();
  const coordinate = event.clientX - rect.left;
  const point = targets.reduce((a,b) => Math.abs(a.x-coordinate) <= Math.abs(b.x-coordinate) ? a : b);
  tip.textContent = fullDate.format(new Date(point.date)) + '\n' + targets.filter(target => target.date === point.date).map(target => target.name + ' · ' + number(target.value)).join('\n');
  tip.hidden = false;
  tip.style.left = Math.max(0, Math.min(rect.width - tip.offsetWidth, point.x + 8)) + 'px';
  tip.style.top = '7px';
});
$('chart').addEventListener('pointerleave', () => { $('tooltip').hidden = true; });
new ResizeObserver(() => draw()).observe($('chart'));
window.addEventListener('storage', event => {
  if (event.key !== storeKey) return;
  const data = local();
  saved = data?.rows || [];
  loadProfiles(data);
  if (account && !profileFor(account)) account = '';
  demo = data?.mode ? data.mode === 'demo' : !saved.length;
  render();
});
render();
if (storageError) message(storageError);
