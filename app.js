/* VΛNTR Orders · app.js · версия 3.1 */

/* ---------- ИНИЦИАЛИЗАЦИЯ ---------- */
const APP_VERSION = '3.1';
const SUPABASE_URL = 'https://oabfhrabmszvtciassfs.supabase.co';
const SUPABASE_KEY = 'sb_publishable_s7wXxo6hK27X_4u5WQf5HA_UG_4V_l5';
const ADMIN_IDS = [7279916060];

const DEFAULT_TEMPLATE = `💎 <b>NEW COLLECTION | ВЫГОДНОЕ ПРЕДЛОЖЕНИЕ</b>
📦 Артикул: <b>{article}</b>
🏷 Категория: <b>#{category}</b>
💸 <b>СТОИМОСТЬ</b>
🏷 Цена: <b>{price} сум</b> (+ карго)
📐 Размеры в наличии: <b>{sizes}</b>
🚚 <b>ДОСТАВКА</b>
✈️ Авиа: 7–10 дней (15 000 сум / 100 г)
🚛 Авто: 15–20 дней (10 000 сум / 100 г)
🛡 Гарантия возврата при наличии брака
🎨 Все палитры и цвета — в комментариях ниже!
📩 Оформить заказ: @VANTERSHOPsupport`;

const SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];
const Y = '<span class="cny">¥</span>'; // красный значок юаня

// статусы позиции заказа
const STAGES = [
  { k: 'todo', t: 'К заказу', btn: 'Заказал ✓', next: 'ordered', prev: null },
  { k: 'ordered', t: 'В пути', btn: 'Приехало ✓', next: 'arrived', prev: 'todo' },
  { k: 'arrived', t: 'Приехало', btn: 'Выдал ✓', next: 'delivered', prev: 'ordered' },
  { k: 'delivered', t: 'Выдано', btn: null, next: null, prev: 'arrived' }
];
const stageOf = i => STAGES.some(s => s.k === i.stage) ? i.stage : (i.ordered ? 'ordered' : 'todo');

const tg = window.Telegram.WebApp;
tg.ready();
tg.expand();

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = s => document.querySelector(s);

let tab = 'orders';
let orderTab = 'todo';
let pubTab = 'card';
let rate = 0;
let rateSource = '';
let orders = [];
let clients = [];
let draft = [];
let lastPhoto = null;
let lastPublishedArticle = 0;
let postTemplate = localStorage.getItem('post_template') || DEFAULT_TEMPLATE;
let schedItems = [];
let theme = localStorage.getItem('theme') || 'dark';
let editArticle = null;     // если не null, главная форма работает как редактор поста
let useTimer = false;       // публикация по таймеру
let colorFiles = [];        // файлы расцветок текущей карточки
const pubSizes = new Set();
let payFilter = 'all';          // все / не оплачено / оплачено
const openGroups = new Set();   // раскрытые клиенты в заказах
let editingItem = null;         // позиция, которая сейчас правится
let panelClient = null;         // клиент с открытой панелью «имя / объединить»
let preClient = null;           // клиент, выбранный кнопкой «+ товар»
const panes = {};           // готовые вкладки: поля остаются заполненными при переключении

const me = tg.initDataUnsafe && tg.initDataUnsafe.user;
if (!me || !ADMIN_IDS.includes(me.id)) {
  document.body.innerHTML = '<div class="empty">Нет доступа</div>';
  throw new Error('denied');
}

/* ---------- УТИЛИТЫ ---------- */
const fmt = n => Math.round(n || 0).toLocaleString('ru-RU');
const fmtRate = n => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const esc = s => (s ?? '').toString().replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const digits = s => String(s ?? '').replace(/\D/g, '');
const fmtDigits = s => { const d = digits(s).slice(0, 10); return d ? Number(d).toLocaleString('ru-RU') : ''; };
const artLabel = n => 'N°' + String(n).padStart(5, '0');

function bindMoney(el, cb) {
  if (!el) return;
  el.addEventListener('input', () => {
    el.value = fmtDigits(el.value);
    if (cb) cb();
  });
}

function alertMsg(m) { if (tg.showAlert) tg.showAlert(m); else alert(m); }

function askConfirm(text) {
  return new Promise(resolve => {
    try {
      if (tg.showConfirm) { tg.showConfirm(text, resolve); return; }
    } catch (_) {}
    resolve(confirm(text));
  });
}

// ни один шаг не может повиснуть молча
function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(label + ': нет ответа за ' + Math.round(ms / 1000) + ' с')), ms);
    promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

function cleanCategoryValue(cat) { return String(cat || '').replace(/^#+/, '').trim(); }

function toLocalInput(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fmtDuration(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return m + ' мин';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' ч ' + (m % 60) + ' мин';
  return Math.floor(h / 24) + ' д ' + (h % 24) + ' ч';
}

function renderFilePreviews(inputEl, previewId, labelId, emptyText) {
  const files = [...(inputEl.files || [])];
  const box = document.getElementById(previewId);
  const label = document.getElementById(labelId);
  const drop = inputEl.closest('.file-drop') || document.querySelector(`[data-for="${inputEl.id}"]`);

  if (!files.length) {
    if (box) { box.innerHTML = ''; box.classList.add('hide'); }
    if (label) label.textContent = emptyText;
    if (drop) drop.classList.remove('has-file');
    return;
  }

  if (drop) drop.classList.add('has-file');
  if (label) label.textContent = files.length === 1 ? files[0].name : `Выбрано фото: ${files.length} шт.`;

  if (box) {
    box.classList.remove('hide');
    box.innerHTML = files.map((f, i) => {
      const u = URL.createObjectURL(f);
      return `<div class="preview-thumb"><img src="${u}" onload="URL.revokeObjectURL(this.src)">${files.length > 1 ? `<span>#${i + 1}</span>` : ''}</div>`;
    }).join('');
  }
}

function renderTemplatePreview(tpl, s = {}) {
  const art = s.article || 'N°00012';
  const cat = esc(cleanCategoryValue(s.category) || 'Футболка оверсайз');
  const raw = Number(digits(s.price) || 85000);
  const priceStr = Number.isFinite(raw) && raw > 0 ? fmt(raw) : esc(s.price || '85 000');
  const sizes = esc(s.sizes || 'S • M • L • XL');
  const link = String(s.link || '').trim();

  let html = tpl
    .replace(/\{article\}/g, esc(art))
    .replace(/\{category\}/g, cat)
    .replace(/\{price\}/g, priceStr)
    .replace(/\{sizes\}/g, sizes)
    .replace(/\{link\}/g, esc(link));

  if (link) html += `\n\n\nСсылка на Pin-Duoduo:\n<a href="${esc(link)}">${esc(link)}</a>`;
  return html;
}

/* ---------- ЗАПРОСЫ К СЕРВЕРУ ---------- */
async function callFn(action, payload = {}, ms = 45000) {
  const res = await withTimeout(
    db.functions.invoke('publish-card', { body: { action, ...payload, initData: tg.initData } }),
    ms,
    'Ответ сервера'
  );
  const { data, error } = res;

  if (error) {
    let msg = error.message || 'Ошибка функции';
    try { const r = await error.context.json(); msg = r.error || msg; } catch (_) {}
    throw new Error(msg);
  }
  if (data && data.error) throw new Error(data.error);
  return data || {};
}

/* ---------- ТЕМА ---------- */
function applyTheme() {
  document.documentElement.dataset.theme = theme;
  const bg = theme === 'light' ? '#f2f3f6' : '#121214';
  try { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); } catch (_) {}
  const b = $('#themeBtn');
  if (b) b.textContent = theme === 'light' ? '🌙' : '☀️';
}

/* ---------- ФОТО ---------- */
function compressImage(file, max, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const src = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(src);
      c.toBlob(b => b ? resolve(b) : reject(new Error('Не удалось сжать фото')), 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(src); reject(new Error('Не удалось открыть фото')); };
    img.src = src;
  });
}

// сжимаем; если телефон не справился, отправляем оригинал
async function prepareBlob(file, kind) {
  const [max, q] = kind === 'item' ? [560, 0.68] : [1280, 0.82];
  try {
    const blob = await withTimeout(compressImage(file, max, q), 12000, 'Сжатие фото');
    return { blob, type: 'image/jpeg', ext: 'jpg' };
  } catch (_) {
    const ext = ((file.name || '').split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    return { blob: file, type: file.type || 'image/jpeg', ext };
  }
}

// kind: 'post' (для публикации, удаляется после отправки) или 'item' (фото товара в заказе, лёгкое)
async function uploadFile(file, kind = 'post') {
  if (!file) return null;
  const prep = await prepareBlob(file, kind);
  const name = Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + prep.ext;

  const { error } = await withTimeout(
    db.storage.from('photos').upload(name, prep.blob, { contentType: prep.type }),
    40000,
    'Загрузка фото'
  );
  if (error) throw error;

  return { name, url: db.storage.from('photos').getPublicUrl(name).data.publicUrl };
}

async function removeUploaded(names) {
  const list = (names || []).filter(Boolean);
  if (!list.length) return;
  try { await db.storage.from('photos').remove(list); } catch (_) {}
}

/* ---------- КУРС ЮАНЯ ---------- */
async function fetchCbuRate() {
  const iso = new Date().toISOString().slice(0, 10);
  const r = await fetch('https://cbu.uz/ru/arkhiv-kursov-valyut/json/CNY/' + iso + '/');
  const j = await r.json();
  const row = Array.isArray(j) && j.length ? j[j.length - 1] : null;
  if (!row) throw new Error('empty');
  const v = parseFloat(String(row.Rate).replace(',', '.'));
  const nom = parseFloat(row.Nominal || 1) || 1;
  if (!(v > 0)) throw new Error('bad');
  return v / nom;
}

async function fetchMarketRate() {
  const r = await fetch('https://open.er-api.com/v6/latest/CNY');
  const j = await r.json();
  return j.rates.UZS;
}

function paintRate() {
  const el = $('#rate');
  if (!el) return;
  el.innerHTML = rate ? `1 ${Y} = <b>${fmtRate(rate)}</b> сум · ${rateSource}` : 'курс недоступен';
}

async function loadRate() {
  let r = 0, src = '';
  try { r = await fetchCbuRate(); src = 'курс ЦБ'; } catch (_) {}
  if (!r) { try { r = await fetchMarketRate(); src = 'запасной курс'; } catch (_) {} }

  if (r) {
    rate = r;
    rateSource = src;
    localStorage.setItem('rate', r);
  } else {
    rate = +localStorage.getItem('rate') || 0;
    rateSource = 'сохранённый курс';
  }

  paintRate();
  if (tab === 'stat') render();
}

/* ---------- ДАННЫЕ ---------- */
async function boot() {
  try {
    const d = await callFn('init');
    clients = d.clients || [];
    orders = d.orders || [];
    schedItems = d.scheduled || [];
    if (d.lastArticle) lastPublishedArticle = Number(d.lastArticle);
    if (d.template) { postTemplate = d.template; localStorage.setItem('post_template', postTemplate); }
  } catch (e) {
    alertMsg('Не удалось загрузить данные: ' + e.message);
  }
  render();
}

async function loadData() {
  try {
    const d = await callFn('orders');
    clients = d.clients || [];
    orders = d.orders || [];
  } catch (e) { alertMsg('Не удалось загрузить заказы: ' + e.message); }
  render();
}

function clientName(id) {
  const c = clients.find(x => x.id === id);
  return c ? (c.own_name || (c.username ? '@' + c.username : 'Клиент ' + c.id)) : 'Клиент';
}

function refreshClientOptions() {
  const sel = $('#cl');
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="">— новый клиент —</option>' +
    clients.map(c => `<option value="${c.id}">${esc(clientName(c.id))}</option>`).join('');
  sel.value = cur;
}

/* ---------- НАВИГАЦИЯ ---------- */
function mountPane(name, build, bind) {
  const view = $('#view');
  view.innerHTML = '';
  if (!panes[name]) {
    const box = document.createElement('div');
    box.innerHTML = build();
    panes[name] = box;
    view.appendChild(box);
    bind();
  } else {
    view.appendChild(panes[name]);
  }
}

function render() {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  const view = $('#view');
  const title = $('#title');

  if (tab === 'orders') {
    title.textContent = 'Заказы';
    const shown = STAGES.filter(x => x.k !== 'delivered'); // «Выдано» живёт в профиле
    const counts = {};
    STAGES.forEach(x => counts[x.k] = 0);
    orders.forEach(o => (o.items || []).forEach(i => counts[stageOf(i)]++));
    if (!shown.some(x => x.k === orderTab)) orderTab = 'todo';

    view.innerHTML = `
      <div class="subtabs">
        ${shown.map(x => `<button class="subtab ${orderTab === x.k ? 'on' : ''}" data-order-tab="${x.k}">${x.t}<small>${counts[x.k]}</small></button>`).join('')}
      </div>
      <div class="seg" style="margin-top:0">
        ${[['all', 'Все'], ['unpaid', 'Не оплачено'], ['paid', 'Оплачено']].map(p => `<button type="button" class="seg-b ${payFilter === p[0] ? 'on' : ''}" data-pay="${p[0]}">${p[1]}</button>`).join('')}
      </div>
      ${listHtml(orderTab)}
    `;
    view.querySelectorAll('[data-order-tab]').forEach(b => b.onclick = () => { orderTab = b.dataset.orderTab; render(); });
    view.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => { payFilter = b.dataset.pay; render(); });
    bindMoney($('#ei-price'));
  }

  if (tab === 'add') {
    title.textContent = 'Добавить заказ';
    mountPane('add', formHtml, bindForm);
    refreshClientOptions();
    if (preClient) {
      $('#cl').value = String(preClient);
      $('#newc').classList.add('hide');
      preClient = null;
    }
  }

  if (tab === 'publish') {
    title.textContent = editArticle ? 'Редактирование поста' : 'Публикация';
    mountPane('publish', publishHtml, bindPublish);
    paintSchedList();
  }

  if (tab === 'stat') {
    title.textContent = 'Профиль';
    view.innerHTML = statHtml();
    bindStatCalc();
  }
}

/* ---------- СПИСОК ЗАКАЗОВ (по клиентам) ---------- */
const norm = x => String(x || '').trim().toLowerCase().replace(/^@/, '');
const itemSum = i => Number(i.price_uzs || 0) * Number(i.qty || 0);
const allItems = () => orders.flatMap(o => (o.items || []).map(i => ({ i, cid: o.client_id })));

function groupByClient(pred) {
  const map = new Map();
  orders.forEach(o => (o.items || []).forEach(i => {
    if (!pred(i)) return;
    if (!map.has(o.client_id)) map.set(o.client_id, []);
    map.get(o.client_id).push(i);
  }));
  return [...map.entries()].map(([cid, its]) => ({ cid, its }));
}

function listHtml(stage) {
  const info = STAGES.find(x => x.k === stage);
  const groups = groupByClient(i => stageOf(i) === stage && (payFilter === 'all' || (payFilter === 'paid') === !!i.paid));
  if (!groups.length) return '<div class="empty">Здесь пока пусто</div>';
  return groups.map(g => groupHtml(g, info)).join('');
}

function groupHtml(g, info) {
  const open = openGroups.has(g.cid);
  const qty = g.its.reduce((x, i) => x + (Number(i.qty) || 0), 0);
  const unpaidItems = g.its.filter(i => !i.paid);
  const debt = unpaidItems.reduce((x, i) => x + itemSum(i), 0);
  const state = unpaidItems.length
    ? `<span class="bad-t">не оплачено: ${unpaidItems.length}${debt ? ' · ' + fmt(debt) + ' сум' : ''}</span>`
    : '<span class="ok-t">всё оплачено</span>';

  return `<div class="card grp">
    <div class="grp-head" onclick="toggleGroup(${g.cid})">
      <div style="flex:1;min-width:0">
        <div class="grp-name">${esc(clientName(g.cid))}</div>
        <div class="m">${qty} шт · ${state}</div>
      </div>
      <span class="chev ${open ? 'open' : ''}">▾</span>
    </div>
    ${open ? groupBody(g, info) : ''}
  </div>`;
}

function groupBody(g, info) {
  const allPaid = g.its.every(i => i.paid);
  const rows = g.its.map(i => editingItem === i.id ? editRowHtml(i) : itemRowHtml(i, info)).join('');
  return `<div class="grp-body">
    <div class="item-actions" style="margin:0 0 8px">
      <button class="ghost" onclick="setGroupPaid(${g.cid}, '${info.k}', ${!allPaid})">${allPaid ? 'Снять оплату у всех' : '💰 Все оплачены'}</button>
      <button class="ghost" onclick="addFor(${g.cid})">+ товар</button>
      <button class="ghost" onclick="toggleClientPanel(${g.cid})">⚙ клиент</button>
    </div>
    ${panelClient === g.cid ? clientPanelHtml(g.cid) : ''}
    ${rows}
  </div>`;
}

function itemRowHtml(i, info) {
  return `<div class="irow">
    ${i.photo_url ? `<img src="${esc(i.photo_url)}">` : '<div class="noimg">🛍</div>'}
    <div style="flex:1;min-width:0">
      <div class="t">${esc(i.title)} ×${i.qty}</div>
      <div class="m">${esc(i.size)}${i.color ? ' · ' + esc(i.color) : ''} · ${fmt(itemSum(i))} сум · ${fmt(i.cost_cny)} ${Y}</div>
      <div class="item-actions">
        <button class="pay-btn ${i.paid ? 'on' : ''}" onclick="togglePaid(${i.id})">${i.paid ? '✓ оплачено' : 'не оплачено'}</button>
        ${info.next ? `<button class="btn-go" onclick="moveItem(${i.id}, '${info.next}')">${info.btn}</button>` : ''}
        <button class="ghost" onclick="startEdit(${i.id})">✎</button>
        ${i.pdd_link ? `<button class="ghost" onclick="openPdd(${i.id})">🔗</button>` : ''}
      </div>
    </div>
  </div>`;
}

function editRowHtml(i) {
  const st = STAGES.find(x => x.k === stageOf(i));
  return `<div class="edit-box">
    <label>Название</label><input id="ei-title" value="${esc(i.title)}">
    <div class="g2">
      <div><label>Размер</label><input id="ei-size" value="${esc(i.size)}"></div>
      <div><label>Цвет</label><input id="ei-color" value="${esc(i.color)}"></div>
    </div>
    <div class="g2">
      <div><label>Кол-во</label><input id="ei-qty" type="number" min="1" value="${i.qty}"></div>
      <div><label>Закупка, ${Y} за шт</label><input id="ei-cost" type="number" inputmode="decimal" value="${i.cost_cny}"></div>
    </div>
    <label>Клиенту, сум за шт</label><input id="ei-price" inputmode="numeric" value="${fmtDigits(i.price_uzs)}">
    <label>Ссылка Pinduoduo (по желанию)</label><input id="ei-link" type="url" placeholder="https://..." value="${esc(i.pdd_link || '')}">
    <label>Фото (выбери, если нужно заменить)</label>
    <div class="row">${i.photo_url ? `<img class="thumb" src="${esc(i.photo_url)}">` : ''}<input id="ei-photo" type="file" accept="image/*" style="margin:0"></div>
    <div class="item-actions" style="margin-top:12px">
      <button class="btn-go" onclick="saveItemEdit(${i.id})">Сохранить</button>
      <button class="ghost" onclick="cancelEdit()">Отмена</button>
      ${st && st.prev ? `<button class="ghost" onclick="moveItem(${i.id}, '${st.prev}')">← на шаг назад</button>` : ''}
      <button class="ghost" onclick="delItem(${i.id})">Удалить</button>
    </div>
  </div>`;
}

function clientPanelHtml(cid) {
  const c = clients.find(x => x.id === cid) || {};
  const others = clients.filter(x => x.id !== cid).map(x => `<option value="${x.id}">${esc(clientName(x.id))}</option>`).join('');
  return `<div class="edit-box">
    <label>Имя клиента (должно быть уникальным)</label>
    <div class="row"><input id="cp-name" value="${esc(c.own_name || '')}" placeholder="Например: Эля" style="margin:0"><button class="btn-go" onclick="renameClient(${cid})">Сохранить</button></div>
    <label style="margin-top:14px">Объединить с другим клиентом</label>
    <div class="row"><select id="cp-merge" style="margin:0"><option value="">— куда перенести —</option>${others}</select><button class="ghost" onclick="mergeClient(${cid})">Объединить</button></div>
    <div class="m">Все заказы этого клиента перейдут выбранному. Заказы не пропадают.</div>
  </div>`;
}

function toggleGroup(cid) {
  if (openGroups.has(cid)) { openGroups.delete(cid); if (panelClient === cid) panelClient = null; }
  else openGroups.add(cid);
  render();
}

function toggleClientPanel(cid) { panelClient = panelClient === cid ? null : cid; render(); }

function addFor(cid) {
  preClient = cid;
  tab = 'add';
  render();
}

function openPdd(id) {
  const hit = allItems().find(x => x.i.id === id);
  const url = hit && hit.i.pdd_link;
  if (!url) return;
  try { tg.openLink(url); } catch (_) { window.open(url, '_blank'); }
}

async function togglePaid(id) {
  const hit = allItems().find(x => x.i.id === id);
  if (!hit) return;
  const val = !hit.i.paid;
  hit.i.paid = val;
  render();
  try { await callFn('setPaid', { ids: [id], paid: val }); }
  catch (e) { hit.i.paid = !val; render(); alertMsg('Не получилось: ' + e.message); }
}

async function setGroupPaid(cid, stage, val) {
  const its = [];
  orders.forEach(o => { if (o.client_id === cid) (o.items || []).forEach(i => { if (stageOf(i) === stage) its.push(i); }); });
  if (!its.length) return;
  const before = its.map(i => !!i.paid);
  its.forEach(i => { i.paid = val; });
  render();
  try { await callFn('setPaid', { ids: its.map(i => i.id), paid: val }); }
  catch (e) { its.forEach((i, k) => { i.paid = before[k]; }); render(); alertMsg('Не получилось: ' + e.message); }
}

async function renameClient(cid) {
  const name = $('#cp-name').value.trim();
  if (!name) { alertMsg('Впиши имя'); return; }
  try {
    await callFn('renameClient', { id: cid, ownName: name });
    panelClient = null;
    await loadData();
  } catch (e) { alertMsg(e.message); }
}

async function mergeClient(cid) {
  const target = +$('#cp-merge').value;
  if (!target) { alertMsg('Выбери, к какому клиенту перенести'); return; }
  const ok = await askConfirm(`Перенести все заказы «${clientName(cid)}» к «${clientName(target)}»?\nКлиент «${clientName(cid)}» исчезнет из списка, заказы останутся.`);
  if (!ok) return;
  try {
    await callFn('mergeClients', { sourceId: cid, targetId: target });
    openGroups.delete(cid);
    openGroups.add(target);
    panelClient = null;
    await loadData();
  } catch (e) { alertMsg(e.message); }
}

async function moveItem(id, stage) {
  let it = null;
  orders.forEach(o => (o.items || []).forEach(i => { if (i.id === id) it = i; }));
  if (!it) return;

  const before = { stage: it.stage, ordered: it.ordered };
  it.stage = stage;
  it.ordered = stage !== 'todo';
  render(); // сразу показываем результат, не ждём сервер

  try {
    await callFn('setStage', { id, stage });
  } catch (e) {
    it.stage = before.stage;
    it.ordered = before.ordered;
    render();
    alertMsg('Не получилось: ' + e.message);
  }
}

async function delItem(id) {
  if (!(await askConfirm('Удалить позицию?'))) return;
  try { await callFn('deleteItem', { id }); editingItem = null; await loadData(); } catch (e) { alertMsg(e.message); }
}

function startEdit(id) {
  const hit = allItems().find(x => x.i.id === id);
  if (hit) openGroups.add(hit.cid);
  editingItem = id;
  render();
}

function cancelEdit() { editingItem = null; render(); }

async function saveItemEdit(id) {
  const title = $('#ei-title').value.trim();
  if (!title) { alertMsg('Впиши название'); return; }

  const patch = {
    id, title,
    size: $('#ei-size').value.trim(),
    color: $('#ei-color').value.trim(),
    qty: +$('#ei-qty').value || 1,
    cost_cny: +$('#ei-cost').value || 0,
    price_uzs: +digits($('#ei-price').value) || 0,
    pdd_link: $('#ei-link').value.trim()
  };

  try {
    const file = $('#ei-photo').files[0];
    if (file) {
      const up = await uploadFile(file, 'item');
      patch.photo_url = up.url;
    }
    await callFn('editItem', patch);
    editingItem = null;
    await loadData();
  } catch (e) { alertMsg('Ошибка: ' + e.message); }
}

/* ---------- СТАТИСТИКА ---------- */
function archiveHtml() {
  const groups = groupByClient(i => stageOf(i) === 'delivered');
  if (!groups.length) return '<div class="m">Пока ничего не выдано</div>';
  return groups.map(g => {
    const qty = g.its.reduce((x, i) => x + (Number(i.qty) || 0), 0);
    const unpaid = g.its.filter(i => !i.paid).length;
    const rows = g.its.map(i => `
      <div class="arch-row">
        <div style="flex:1;min-width:0"><b>${esc(i.title)} ×${i.qty}</b><div class="m">${esc(i.size)}${i.color ? ' · ' + esc(i.color) : ''} · ${fmt(itemSum(i))} сум · ${i.paid ? '<span class="ok-t">оплачено</span>' : '<span class="bad-t">не оплачено</span>'}</div></div>
        <button class="ghost" onclick="moveItem(${i.id}, 'arrived')">вернуть</button>
      </div>`).join('');
    return `<details class="card fold"><summary>${esc(clientName(g.cid))}<span class="badge" style="margin-left:8px">${qty} шт</span>${unpaid ? `<span class="badge bad-b">не оплачено: ${unpaid}</span>` : ''}</summary><div class="fold-body">${rows}</div></details>`;
  }).join('');
}

function statHtml() {
  let costCny = 0, revUzs = 0, n = 0, debt = 0, debtN = 0;
  orders.forEach(o => (o.items || []).forEach(i => {
    if (!i.paid) { debt += itemSum(i); debtN++; }
    if (stageOf(i) === 'todo') return;
    costCny += Number(i.cost_cny || 0) * Number(i.qty || 0);
    revUzs += itemSum(i);
    n += Number(i.qty || 0);
  }));
  const profit = revUzs - costCny * rate;

  return `
    <div class="card">
      <label>Прибыль по заказанным</label>
      <div class="big ${profit >= 0 ? 'pos' : 'neg'}">${fmt(profit)} сум</div>
      <div class="conv">≈ ${rate ? fmt(profit / rate) : '—'} ${Y}</div>
    </div>
    <div class="card">
      <label>Клиенты должны (не оплачено)</label>
      <div class="big ${debt ? 'neg' : 'pos'}">${fmt(debt)} сум</div>
      <div class="conv">позиций без оплаты: ${debtN}</div>
    </div>
    <div class="g2">
      <div class="card"><label>Выручка</label><div><b>${fmt(revUzs)}</b> сум</div></div>
      <div class="card"><label>Закупка</label><div><b>${fmt(costCny)}</b> ${Y}</div></div>
    </div>
    <div class="card"><label>Штук заказано</label><div class="big">${n}</div></div>
    <div class="card">
      <label>Калькулятор</label>
      <input id="cc" type="number" inputmode="decimal" placeholder="Сумма в юанях">
      <div class="conv" id="cr">= 0 сум</div>
      <input id="cu" inputmode="numeric" placeholder="Сумма в сумах">
      <div class="conv" id="cr2">= 0 ${Y}</div>
    </div>
    <div class="sec" style="margin:22px 0 12px"><div class="sec-ic">📦</div><div><div class="sec-t">Архив: выдано клиентам</div><div class="sec-s">Здесь лежит всё, что уже отдали</div></div></div>
    ${archiveHtml()}`;
}

function bindStatCalc() {
  $('#cc')?.addEventListener('input', () => {
    $('#cr').textContent = '= ' + fmt((+$('#cc').value || 0) * rate) + ' сум';
  });
  bindMoney($('#cu'), () => {
    $('#cr2').innerHTML = '= ' + (rate ? ((+digits($('#cu').value) || 0) / rate).toFixed(1) : 0) + ' ' + Y;
  });
}

/* ---------- ФОРМА ЗАКАЗА ---------- */
function formHtml() {
  return `
    <div class="card">
      <label>Клиент</label>
      <select id="cl"><option value="">— новый клиент —</option></select>
      <div id="newc">
        <label>Ник в Телеграме</label>
        <input id="un" placeholder="@username">
        <label>Своё имя для клиента</label>
        <input id="on" placeholder="Например, Азиза">
        <div class="dup-hint hide" id="dupHint"></div>
      </div>
    </div>

    <div class="card">
      <label>Фото товара</label>
      <input id="ph" class="file-input-hidden" type="file" accept="image/*">
      <label for="ph" class="file-drop" data-for="ph">
        <div class="file-drop-icon">📷</div>
        <div class="file-drop-text">
          <div class="file-drop-title">Выбрать фото</div>
          <div class="file-drop-sub" id="phLabel">Нажми, чтобы загрузить картинку</div>
        </div>
      </label>
      <div class="preview-strip hide" id="phPreview"></div>

      <label>Название</label>
      <input id="ti" placeholder="Джинсы">

      <div class="g2">
        <div><label>Размер</label><input id="sz"></div>
        <div><label>Цвет</label><input id="co"></div>
      </div>

      <div class="g2">
        <div><label>Кол-во</label><input id="qt" type="number" value="1" min="1"></div>
        <div></div>
      </div>

      <div class="g2">
        <div><label>Закупка, ${Y} за шт</label><input id="cy" type="number" inputmode="decimal"></div>
        <div><label>Клиенту, сум за шт</label><input id="pu" inputmode="numeric" placeholder="160 000"></div>
      </div>

      <label>Ссылка Pinduoduo (по желанию)</label>
      <input id="pl" type="url" placeholder="https://...">

      <div class="conv" id="hn">Закупка ≈ 0 сум</div>
      <button class="ghost" style="margin-top:12px;width:100%" id="more">+ Добавить в список (ещё размер/цвет)</button>
    </div>

    <div id="dr"></div>
    <button class="main" id="save">Сохранить заказ</button>`;
}

function bindForm() {
  $('#cl').onchange = () => $('#newc').classList.toggle('hide', !!$('#cl').value);
  $('#ph').onchange = () => renderFilePreviews($('#ph'), 'phPreview', 'phLabel', 'Нажми, чтобы загрузить картинку');
  $('#cy').oninput = () => { $('#hn').textContent = 'Закупка ≈ ' + fmt((+$('#cy').value || 0) * rate) + ' сум за шт'; };
  bindMoney($('#pu'));
  ['un', 'on'].forEach(id => $('#' + id).addEventListener('input', checkDup));
  $('#more').onclick = pushDraft;
  $('#save').onclick = saveOrder;
  drawDraft();
}

async function pushDraft() {
  if (!$('#ti').value.trim()) { alertMsg('Впиши название'); return; }
  try {
    const file = $('#ph').files[0];
    const up = file ? await uploadFile(file, 'item') : null;
    const url = (up && up.url) || lastPhoto;
    lastPhoto = url;

    draft.push({
      photo_url: url,
      title: $('#ti').value.trim(),
      size: $('#sz').value.trim(),
      color: $('#co').value.trim(),
      qty: +$('#qt').value || 1,
      cost_cny: +$('#cy').value || 0,
      price_uzs: +digits($('#pu').value) || 0,
      pdd_link: $('#pl').value.trim()
    });

    $('#sz').value = '';
    $('#co').value = '';
    $('#qt').value = 1;
    $('#ph').value = '';
    $('#pl').value = '';
    renderFilePreviews($('#ph'), 'phPreview', 'phLabel', 'Нажми, чтобы загрузить картинку');
    drawDraft();
  } catch (e) { alertMsg('Ошибка загрузки фото: ' + e.message); }
}

// такой клиент уже есть? (имя и ник сравниваются без учёта регистра)
function findDup() {
  const un = norm($('#un').value), on = norm($('#on').value);
  return clients.find(c => (on && norm(c.own_name) === on) || (un && norm(c.username) === un)) || null;
}

function checkDup() {
  const box = $('#dupHint');
  const c = findDup();
  box.classList.toggle('hide', !c);
  if (!c) return;
  box.innerHTML = `⚠️ Такой клиент уже есть: <b>${esc(clientName(c.id))}</b>. <button type="button" class="ghost" id="dupPick">Выбрать его</button>`;
  $('#dupPick').onclick = () => {
    $('#cl').value = String(c.id);
    $('#newc').classList.add('hide');
    $('#un').value = '';
    $('#on').value = '';
    box.classList.add('hide');
  };
}

function drawDraft() {
  const d = $('#dr');
  if (!d) return;
  d.innerHTML = draft.map((x, k) => `
    <div class="card row sp">
      <div>${esc(x.title)} ×${x.qty}<div class="m">${esc(x.size)} · ${esc(x.color)}</div></div>
      <button class="ghost" onclick="removeDraft(${k})">✕</button>
    </div>`).join('');
}

function removeDraft(k) { draft.splice(k, 1); drawDraft(); }

async function saveOrder() {
  const btn = $('#save');
  try {
    if ($('#ti').value.trim()) await pushDraft();
    if (!draft.length) { alertMsg('Добавь хотя бы одну позицию'); return; }

    const cid = +$('#cl').value;
    let nc = null;
    if (!cid) {
      const un = $('#un').value.replace('@', '').trim();
      const on = $('#on').value.trim();
      if (!un && !on) { alertMsg('Укажи ник или имя клиента'); return; }
      const dup = findDup();
      if (dup) { alertMsg('Клиент «' + clientName(dup.id) + '» уже есть. Выбери его в списке'); return; }
      nc = { username: un, ownName: on };
    }

    btn.disabled = true;
    btn.textContent = 'Сохраняю...';
    await callFn('saveOrder', { clientId: cid || null, newClient: nc, items: draft });

    draft = [];
    lastPhoto = null;
    delete panes.add; // после сохранения форма заказа начинается с чистого листа
    tab = 'orders';
    orderTab = 'todo';
    await loadData();
    alertMsg('Заказ сохранён');
  } catch (e) {
    alertMsg('Ошибка: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Сохранить заказ';
  }
}

/* ---------- ПУБЛИКАЦИЯ: РАЗМЕТКА ---------- */
function publishHtml() {
  pubSizes.clear();
  colorFiles = [];
  const sizeChips = SIZES.map(s => `<button type="button" class="size-chip" data-size="${s}">${s}</button>`).join('');

  return `
    <div class="subtabs">
      <button class="subtab ${pubTab === 'card' ? 'on' : ''}" data-pub-tab="card">Карточка</button>
      <button class="subtab ${pubTab === 'tpl' ? 'on' : ''}" data-pub-tab="tpl">Шаблон</button>
    </div>

    <div id="pubCard" class="${pubTab === 'card' ? '' : 'hide'}">

      <div class="banner hide" id="editBanner">
        <div>✏️</div>
        <div>Редактирование <b id="editTitle"></b><div class="m" id="editInfo"></div></div>
        <button class="ghost" id="editCancel">Отмена</button>
      </div>

      <div class="card">
        <div class="sec">
          <div class="sec-ic">🛍</div>
          <div>
            <div class="sec-t" id="formTitle">Новый товар</div>
            <div class="sec-s" id="formSub">Карточка уйдёт в канал и в группу «Товары»</div>
          </div>
        </div>

        <div id="photoBlock">
          <input id="pubPhoto" class="file-input-hidden" type="file" accept="image/*">
          <label for="pubPhoto" class="file-drop" data-for="pubPhoto">
            <div class="file-drop-icon">🖼️</div>
            <div class="file-drop-text">
              <div class="file-drop-title">Главное фото</div>
              <div class="file-drop-sub" id="pubPhotoLabel">Фото не выбрано</div>
            </div>
          </label>
          <div class="preview-strip hide" id="pubPhotoPreview"></div>
        </div>

        <label>Категория</label>
        <input id="pubCategory" placeholder="Например: коженка">

        <label>Цена, сум</label>
        <input id="pubPrice" inputmode="numeric" autocomplete="off" placeholder="160 000">
        <div class="price-hint" id="pubPriceHint"></div>

        <label>Размеры (нажми, чтобы выбрать)</label>
        <div class="size-row">${sizeChips}</div>

        <label>Ссылка Pin-Duoduo (только для группы «Товары»)</label>
        <input id="pubLink" type="url" placeholder="https://...">

        <div id="timerBlock">
          <div class="sep"></div>
          <label>Когда опубликовать</label>
          <div class="seg">
            <button type="button" class="seg-b on" data-when="now">Сразу</button>
            <button type="button" class="seg-b" data-when="timer">🕒 По таймеру</button>
          </div>
          <div class="timer-box hide" id="schedPanel">
            <label>Дата и время</label>
            <input id="schedAt" type="datetime-local">
            <div class="m">Пост уйдёт сам, даже если приложение закрыто. Несколько карточек на одно время выходят одна за другой с паузой в полсекунды.</div>
          </div>
        </div>

        <div class="block"><button class="main" id="publishBtn">Опубликовать карточку</button></div>
        <div class="status-line hide" id="pubStatus"></div>
      </div>

      <details class="card fold" id="colorsFold">
        <summary>🎨 Расцветки <span class="badge" id="colorsCount">0 фото</span></summary>
        <div class="fold-body">
          <div class="note"><div>💬</div><div>Фото уйдут в комментарии прямо под этим постом, как ответы на карточку. Отправляются вместе с публикацией. В группу «Товары» не попадают.</div></div>
          <input id="colorPhotos" class="file-input-hidden" type="file" accept="image/*" multiple>
          <label for="colorPhotos" class="file-drop" data-for="colorPhotos">
            <div class="file-drop-icon">🎨</div>
            <div class="file-drop-text">
              <div class="file-drop-title">Выбрать фото расцветок</div>
              <div class="file-drop-sub" id="colorPhotosLabel">Можно сразу несколько</div>
            </div>
          </label>
          <div class="preview-strip hide" id="colorPhotosPreview"></div>
        </div>
      </details>

      <div class="card">
        <div class="sec">
          <div class="sec-ic">⏰</div>
          <div><div class="sec-t">Запланированные</div><div class="sec-s">Уйдут сами. Можно ускорить или отменить</div></div>
        </div>
        <div id="schedList"><div class="m">Загружаю…</div></div>
      </div>

      <div class="card">
        <div class="sec">
          <div class="sec-ic">✏️</div>
          <div><div class="sec-t">Править пост</div><div class="sec-s">Исправит текст в канале и в группе «Товары»</div></div>
        </div>
        <div class="row" style="align-items:flex-end">
          <div style="flex:1"><label>Артикул</label><input id="edArticle" inputmode="numeric" placeholder="02970" style="margin-bottom:0"></div>
          <button class="ghost" id="edLoadBtn" style="height:46px">Открыть</button>
        </div>
      </div>

      <details class="card fold">
        <summary>👁 Как будет выглядеть пост</summary>
        <div class="fold-body"><div class="tpl-box" id="cardPreview"></div></div>
      </details>
    </div>

    <div id="pubTpl" class="${pubTab === 'tpl' ? '' : 'hide'}">
      <div class="card">
        <div class="sec">
          <div class="sec-ic">📝</div>
          <div><div class="sec-t">Шаблон поста</div><div class="sec-s">Меняешь здесь, и все следующие посты выходят по новому тексту</div></div>
        </div>
        <label>Так выглядит сейчас</label>
        <div class="tpl-box" id="tplPreview"></div>
        <label>Вставить в текст (нажми на тег)</label>
        <div class="tag-chips">
          <span class="chip" data-tag="{article}">артикул</span>
          <span class="chip" data-tag="{category}">категория</span>
          <span class="chip" data-tag="{price}">цена</span>
          <span class="chip" data-tag="{sizes}">размеры</span>
        </div>
        <textarea id="tplInput">${esc(postTemplate)}</textarea>
        <div class="row">
          <button class="main" id="saveTplBtn" style="flex:1">Сохранить шаблон</button>
          <button class="ghost" id="resetTplBtn">Сброс</button>
        </div>
      </div>
    </div>`;
}

/* ---------- ПУБЛИКАЦИЯ: ПОМОЩНИКИ ---------- */
function nextArticleLabel() { return artLabel((lastPublishedArticle || 2970) + 1); }

function updateCardPreview() {
  const b = $('#cardPreview');
  if (!b) return;
  b.innerHTML = renderTemplatePreview(postTemplate, {
    article: editArticle ? artLabel(editArticle) : nextArticleLabel(),
    category: $('#pubCategory')?.value.trim(),
    price: digits($('#pubPrice')?.value),
    sizes: SIZES.filter(s => pubSizes.has(s)).join(' • '),
    link: $('#pubLink')?.value.trim()
  });
}

function updateTplPreview() {
  const b = $('#tplPreview');
  if (b) b.innerHTML = renderTemplatePreview($('#tplInput').value, { article: nextArticleLabel() });
}

function updatePriceHint() {
  const h = $('#pubPriceHint');
  if (!h) return;
  const d = digits($('#pubPrice').value);
  h.classList.remove('warn');
  if (!d) { h.textContent = ''; return; }
  const n = Number(d);
  if (n < 1000) { h.classList.add('warn'); h.textContent = '⚠️ ' + fmt(n) + ' сум. Проверь нули.'; }
  else h.textContent = '= ' + fmt(n) + ' сум';
}

function updateColorsCount() {
  const b = $('#colorsCount');
  if (b) b.textContent = colorFiles.length + ' фото';
}

function setPubStatus(text, kind) {
  const el = $('#pubStatus');
  if (!el) return;
  el.classList.toggle('hide', !text);
  el.classList.remove('err', 'ok');
  if (kind) el.classList.add(kind);
  el.textContent = text || '';
}

function setTimerMode(on) {
  useTimer = on;
  document.querySelectorAll('.seg-b').forEach(b => b.classList.toggle('on', (b.dataset.when === 'timer') === on));
  $('#schedPanel').classList.toggle('hide', !on);
  if (on && !$('#schedAt').value) $('#schedAt').value = toLocalInput(new Date(Date.now() + 10 * 60000));
  updatePublishButton();
}

function updatePublishButton() {
  const b = $('#publishBtn');
  if (!b) return;
  b.textContent = editArticle ? 'Сохранить изменения' : (useTimer ? 'Запланировать публикацию' : 'Опубликовать карточку');
}

function syncSizeChips() {
  document.querySelectorAll('.size-chip').forEach(c => c.classList.toggle('on', pubSizes.has(c.dataset.size)));
}

/* черновик (текст, цена, размеры) переживает закрытие приложения */
function savePubDraft() {
  if (editArticle) return;
  try {
    localStorage.setItem('pub_draft', JSON.stringify({
      category: $('#pubCategory').value, price: $('#pubPrice').value,
      link: $('#pubLink').value, sizes: [...pubSizes]
    }));
  } catch (_) {}
}

function restorePubDraft() {
  try {
    const d = JSON.parse(localStorage.getItem('pub_draft') || 'null');
    if (!d) return;
    $('#pubCategory').value = d.category || '';
    $('#pubPrice').value = fmtDigits(d.price || '');
    $('#pubLink').value = d.link || '';
    (d.sizes || []).forEach(x => pubSizes.add(x));
    syncSizeChips();
    updatePriceHint();
  } catch (_) {}
}

function clearPubDraft() { try { localStorage.removeItem('pub_draft'); } catch (_) {} }

function resetPublishForm() {
  $('#pubPhoto').value = '';
  renderFilePreviews($('#pubPhoto'), 'pubPhotoPreview', 'pubPhotoLabel', 'Фото не выбрано');
  $('#colorPhotos').value = '';
  renderFilePreviews($('#colorPhotos'), 'colorPhotosPreview', 'colorPhotosLabel', 'Можно сразу несколько');
  colorFiles = [];
  updateColorsCount();
  $('#pubCategory').value = '';
  $('#pubPrice').value = '';
  $('#pubLink').value = '';
  pubSizes.clear();
  syncSizeChips();
  $('#schedAt').value = '';
  setEditMode(false);
  setTimerMode(false);
  clearPubDraft();
  updatePriceHint();
  updateCardPreview();
}

/* ---------- ПУБЛИКАЦИЯ: РЕЖИМ РЕДАКТИРОВАНИЯ ---------- */
function setEditMode(on, article) {
  editArticle = on ? article : null;
  $('#editBanner').classList.toggle('hide', !on);
  $('#photoBlock').classList.toggle('hide', on);
  $('#timerBlock').classList.toggle('hide', on);
  $('#formTitle').textContent = on ? 'Редактирование поста' : 'Новый товар';
  $('#formSub').textContent = on ? 'Фото менять не нужно. Расцветки можно добавить ниже' : 'Карточка уйдёт в канал и в группу «Товары»';
  if (on) $('#editTitle').textContent = artLabel(article);
  $('#title').textContent = on ? 'Редактирование поста' : 'Публикация';
  updatePublishButton();
}

async function loadEdit() {
  const art = Number(digits($('#edArticle').value));
  if (!art) { alertMsg('Введи артикул, например 02970'); return; }

  const btn = $('#edLoadBtn');
  btn.disabled = true;
  try {
    const p = await callFn('postInfo', { article: art });

    resetPublishForm();
    setEditMode(true, art);

    $('#pubCategory').value = p.category || '';
    $('#pubPrice').value = fmtDigits(p.price || '');
    $('#pubLink').value = p.link || '';
    (p.sizes || '').split('•').map(x => x.trim().toUpperCase()).filter(x => SIZES.includes(x)).forEach(x => pubSizes.add(x));
    syncSizeChips();

    $('#editInfo').textContent = (p.hasGroup ? 'канал + «Товары»' : 'только канал') +
      (p.colorCount ? ` · расцветок: ${p.colorCount}` : '');

    pubTab = 'card';
    document.querySelectorAll('[data-pub-tab]').forEach(x => x.classList.toggle('on', x.dataset.pubTab === 'card'));
    $('#pubCard').classList.remove('hide');
    $('#pubTpl').classList.add('hide');

    updatePriceHint();
    updateCardPreview();
    setPubStatus('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) {
    alertMsg(e.message);
  } finally {
    btn.disabled = false;
  }
}

/* ---------- ПУБЛИКАЦИЯ: ОТПРАВКА ---------- */
function readForm() {
  return {
    category: $('#pubCategory').value.trim(),
    price: digits($('#pubPrice').value),
    sizes: SIZES.filter(s => pubSizes.has(s)).join(' • '),
    link: $('#pubLink').value.trim()
  };
}

async function submitCard() {
  if (editArticle) return saveEdit();
  return publishCard();
}

async function publishCard() {
  const btn = $('#publishBtn');
  const file = $('#pubPhoto').files[0];
  const f = readForm();
  const when = useTimer ? new Date($('#schedAt').value) : null;

  if (!file || !f.category || !f.price || !f.sizes) {
    const msg = 'Выбери главное фото, укажи категорию, цену и хотя бы один размер';
    setPubStatus('⚠️ ' + msg, 'err');
    alertMsg(msg);
    return;
  }
  if (when && (!Number.isFinite(when.getTime()) || when.getTime() < Date.now() + 60000)) {
    const msg = 'Время публикации должно быть не раньше чем через минуту';
    setPubStatus('⚠️ ' + msg, 'err');
    alertMsg(msg);
    return;
  }

  const whenText = when ? when.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  const ok = await askConfirm(
    (when ? `Запланировать на ${whenText}?\n` : '') +
    `Цена: ${fmt(Number(f.price))} сум\nРазмеры: ${f.sizes}` +
    (when ? '' : '\n\nОпубликовать сейчас?')
  );
  if (!ok) return;

  btn.disabled = true;
  btn.textContent = when ? 'Планирую...' : 'Публикую...';

  let mainUp = null;
  let colorUp = [];

  try {
    setPubStatus('⏳ Загружаю фото…');
    [mainUp, colorUp] = await Promise.all([
      uploadFile(file, 'post'),
      Promise.all(colorFiles.map(x => uploadFile(x, 'post')))
    ]);

    const payload = {
      ...f,
      photoUrl: mainUp.url,
      template: postTemplate,
      colorPhotos: colorUp.map(u => u.url)
    };

    if (when) {
      setPubStatus('⏳ Ставлю на таймер…');
      await callFn('schedule', { ...payload, scheduledAt: when.toISOString() });
      resetPublishForm();
      await refreshScheduled();
      setPubStatus('✅ Запланировано на ' + whenText, 'ok');
      alertMsg('Запланировано на ' + whenText);
    } else {
      setPubStatus('⏳ Отправляю в Telegram…');
      const res = await callFn('publish', payload, 60000);
      lastPublishedArticle = Number(res.article);
      resetPublishForm();

      const num = artLabel(lastPublishedArticle);
      const notes = [];
      if (res.group_error) notes.push('в «Товары» не ушла: ' + res.group_error);
      if (res.colors_error) notes.push('расцветки не прикрепились: ' + res.colors_error);

      if (notes.length) {
        setPubStatus('⚠️ Карточка ' + num + ' опубликована, но ' + notes.join('; '), 'err');
        alertMsg('Карточка ' + num + ' опубликована, но ' + notes.join('; '));
      } else {
        setPubStatus('✅ Карточка ' + num + ' опубликована' + (res.colors_sent ? ' + расцветок: ' + res.colors_sent : ''), 'ok');
        alertMsg('Карточка ' + num + ' опубликована!');
      }
    }
  } catch (e) {
    await removeUploaded([mainUp && mainUp.name, ...colorUp.map(u => u && u.name)]);
    let msg = e.message || String(e);
    if (/auth/i.test(msg)) msg += ' (закрой мини-апп и открой заново)';
    setPubStatus('⚠️ ' + msg, 'err');
    alertMsg('Ошибка: ' + msg);
  } finally {
    btn.disabled = false;
    updatePublishButton();
  }
}

async function saveEdit() {
  const btn = $('#publishBtn');
  const f = readForm();

  if (!f.category || !f.price || !f.sizes) {
    const msg = 'Заполни категорию, цену и хотя бы один размер';
    setPubStatus('⚠️ ' + msg, 'err');
    alertMsg(msg);
    return;
  }

  const ok = await askConfirm(`Сохранить изменения ${artLabel(editArticle)}?\nЦена: ${fmt(Number(f.price))} сум\nРазмеры: ${f.sizes}`);
  if (!ok) return;

  btn.disabled = true;
  btn.textContent = 'Сохраняю...';

  let colorUp = [];
  try {
    setPubStatus('⏳ Обновляю текст в каналах…');
    const r = await callFn('edit', { article: editArticle, ...f });

    let colorMsg = '';
    if (colorFiles.length) {
      setPubStatus('⏳ Добавляю расцветки в комментарии…');
      colorUp = await Promise.all(colorFiles.map(x => uploadFile(x, 'post')));
      try {
        const c = await callFn('addColors', { article: editArticle, photos: colorUp.map(u => u.url) }, 60000);
        colorMsg = ' · расцветок добавлено: ' + c.sent;
      } catch (e) {
        colorMsg = ' · расцветки не добавились: ' + e.message;
        await removeUploaded(colorUp.map(u => u.name));
      }
    }

    const num = artLabel(editArticle);
    resetPublishForm();
    const text = 'Пост ' + num + ' обновлён' + (r.group_error ? ' (в «Товары» не вышло: ' + r.group_error + ')' : '') + colorMsg;
    setPubStatus((r.group_error || colorMsg.includes('не добавились') ? '⚠️ ' : '✅ ') + text, r.group_error ? 'err' : 'ok');
    alertMsg(text);
  } catch (e) {
    await removeUploaded(colorUp.map(u => u && u.name));
    setPubStatus('⚠️ ' + e.message, 'err');
    alertMsg('Ошибка: ' + e.message);
  } finally {
    btn.disabled = false;
    updatePublishButton();
  }
}

/* ---------- ЗАПЛАНИРОВАННЫЕ ---------- */
async function refreshScheduled() {
  try {
    const d = await callFn('listScheduled');
    schedItems = d.items || [];
  } catch (_) {
    const b = $('#schedList');
    if (b) b.innerHTML = '<div class="m">Не загрузилось</div>';
    return;
  }
  paintSchedList();
}

function paintSchedList() {
  const b = $('#schedList');
  if (!b) return;
  if (!schedItems.length) { b.innerHTML = '<div class="m">Нет запланированных</div>'; return; }

  const now = Date.now();
  b.innerHTML = schedItems.map(s => {
    const dt = new Date(s.scheduled_at);
    const when = dt.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

    let state;
    if (s.status === 'failed') state = `<div class="err-text">❌ ${esc(s.last_error || 'Ошибка')} · попыток: ${s.attempts}</div>`;
    else if (s.status === 'firing' || dt.getTime() <= now) state = '<div class="count">🚀 публикуется…</div>';
    else state = `<div class="count">⏳ через ${fmtDuration(dt.getTime() - now)}</div>`;

    const colors = Array.isArray(s.color_photos) && s.color_photos.length ? `<div class="m">🎨 Расцветок: ${s.color_photos.length}</div>` : '';
    const fireBtn = s.status === 'firing' ? '' : `<button class="ghost" onclick="fireNow(${s.id})">${s.status === 'failed' ? 'Ещё раз' : 'Сейчас'}</button>`;
    const cancelBtn = s.status === 'firing' ? '' : `<button class="ghost" onclick="cancelSched(${s.id})">Отменить</button>`;

    return `
      <div class="sched-item">
        <div class="row sp">
          <div style="flex:1;min-width:0">
            <div class="sched-time">${esc(s.category)} · ${fmt(+digits(s.price))} сум</div>
            <div class="m">${when} · ${esc(s.sizes || '')}</div>
            ${colors}${state}
          </div>
          <span class="badge ${s.status === 'failed' ? '' : 'g'}">${s.status === 'failed' ? 'ошибка' : 'ждёт'}</span>
        </div>
        <div class="mini-row">${fireBtn}${cancelBtn}</div>
      </div>`;
  }).join('');
}

async function fireNow(id) {
  try {
    const r = await callFn('fire', { id }, 60000);
    if (r.article) lastPublishedArticle = Math.max(lastPublishedArticle, Number(r.article));
    await refreshScheduled();
    alertMsg('Опубликовано: ' + artLabel(r.article) + (r.colors_error ? '\nРасцветки не прикрепились: ' + r.colors_error : ''));
  } catch (e) {
    await refreshScheduled();
    alertMsg('Не получилось: ' + e.message);
  }
}

async function cancelSched(id) {
  if (!(await askConfirm('Отменить публикацию?'))) return;
  try { await callFn('unschedule', { id }); await refreshScheduled(); } catch (e) { alertMsg(e.message); }
}

/* ---------- ПУБЛИКАЦИЯ: ПРИВЯЗКА СОБЫТИЙ ---------- */
function bindPublish() {
  document.querySelectorAll('[data-pub-tab]').forEach(b => b.onclick = () => {
    pubTab = b.dataset.pubTab;
    document.querySelectorAll('[data-pub-tab]').forEach(x => x.classList.toggle('on', x.dataset.pubTab === pubTab));
    $('#pubCard').classList.toggle('hide', pubTab !== 'card');
    $('#pubTpl').classList.toggle('hide', pubTab !== 'tpl');
  });

  bindMoney($('#pubPrice'), () => { updatePriceHint(); updateCardPreview(); savePubDraft(); });

  document.querySelectorAll('.size-chip').forEach(chip => chip.onclick = () => {
    const s = chip.dataset.size;
    if (pubSizes.has(s)) pubSizes.delete(s); else pubSizes.add(s);
    chip.classList.toggle('on', pubSizes.has(s));
    updateCardPreview();
    savePubDraft();
  });

  ['pubCategory', 'pubLink'].forEach(id => $('#' + id).addEventListener('input', () => { updateCardPreview(); savePubDraft(); }));

  $('#pubPhoto').onchange = () => renderFilePreviews($('#pubPhoto'), 'pubPhotoPreview', 'pubPhotoLabel', 'Фото не выбрано');
  $('#colorPhotos').onchange = () => {
    renderFilePreviews($('#colorPhotos'), 'colorPhotosPreview', 'colorPhotosLabel', 'Можно сразу несколько');
    colorFiles = [...$('#colorPhotos').files];
    updateColorsCount();
  };

  document.querySelectorAll('.seg-b').forEach(b => b.onclick = () => setTimerMode(b.dataset.when === 'timer'));

  $('#publishBtn').onclick = submitCard;
  $('#editCancel').onclick = () => { resetPublishForm(); setPubStatus(''); };
  $('#edLoadBtn').onclick = loadEdit;

  /* шаблон */
  $('#tplInput').oninput = updateTplPreview;
  document.querySelectorAll('.chip[data-tag]').forEach(chip => chip.onclick = () => {
    const ta = $('#tplInput'), tag = chip.dataset.tag;
    const s = ta.selectionStart ?? ta.value.length, e = ta.selectionEnd ?? ta.value.length;
    ta.value = ta.value.slice(0, s) + tag + ta.value.slice(e);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = s + tag.length;
    updateTplPreview();
  });

  $('#saveTplBtn').onclick = async () => {
    const btn = $('#saveTplBtn');
    btn.disabled = true;
    btn.textContent = 'Сохраняю...';
    try {
      await callFn('saveTemplate', { template: $('#tplInput').value });
      postTemplate = $('#tplInput').value.trim() || DEFAULT_TEMPLATE;
      localStorage.setItem('post_template', postTemplate);
      updateTplPreview();
      updateCardPreview();
      alertMsg('Шаблон сохранён');
    } catch (e) {
      alertMsg('Ошибка: ' + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Сохранить шаблон';
    }
  };
  $('#resetTplBtn').onclick = () => { $('#tplInput').value = DEFAULT_TEMPLATE; updateTplPreview(); };

  restorePubDraft();
  updateCardPreview();
  updateTplPreview();
  updatePublishButton();
}

/* ---------- СТАРТ ---------- */
document.querySelectorAll('.tab').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); });

$('#themeBtn').onclick = () => {
  theme = theme === 'light' ? 'dark' : 'light';
  localStorage.setItem('theme', theme);
  applyTheme();
};
$('#rate').onclick = () => loadRate();

// метка версии: по ней видно, что загрузился новый код
document.querySelector('.hd-left').insertAdjacentHTML('beforeend', '<div class="ver">v' + APP_VERSION + '</div>');

applyTheme();

// курс: при запуске, каждые 10 минут и при возвращении в приложение
setInterval(loadRate, 10 * 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    loadRate();
    if (tab === 'publish') refreshScheduled();
  }
});

// список запланированных обновляется раз в полминуты, только когда он на экране
setInterval(() => {
  if (tab === 'publish' && !document.hidden) refreshScheduled();
}, 30000);

boot();
loadRate();
