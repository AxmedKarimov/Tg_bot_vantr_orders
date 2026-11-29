/* ---------- ИНИЦИАЛИЗАЦИЯ ---------- */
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
const Y = '<span class="cny">¥</span>';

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
let rateTime = '';
let orders = [];
let clients = [];
let draft = [];
let lastPhoto = null;
let lastPublishedArticle = null;
let postTemplate = localStorage.getItem('post_template') || DEFAULT_TEMPLATE;
const pubSizes = new Set();
let schedItems = [];
let editArticle = null;
let theme = localStorage.getItem('theme') || 'dark';

const me = tg.initDataUnsafe && tg.initDataUnsafe.user;

if (!me || !ADMIN_IDS.includes(me.id)) {
  document.body.innerHTML = '<div class="empty">Нет доступа</div>';
  throw new Error('denied');
}

/* ---------- КОЛЬЦО К ФУНКЦИИ ---------- */
async function callFn(action, payload = {}) {
  const { data, error } = await db.functions.invoke('publish-card', {
    body: { action, ...payload, initData: tg.initData }
  });

  if (error) {
    let message = error.message || 'Ошибка запроса';
    try {
      const r = await error.context.json();
      message = r.error || message;
    } catch (_) {}
    throw new Error(message);
  }
  if (data && data.error) throw new Error(data.error);
  return data || {};
}

/* ---------- ТЕМА (день / ночь) ---------- */
function applyTheme() {
  document.documentElement.dataset.theme = theme;
  const bg = theme === 'light' ? '#f2f3f6' : '#121214';
  try {
    tg.setHeaderColor(bg);
    tg.setBackgroundColor(bg);
  } catch (_) {}
  const b = $('#themeBtn');
  if (b) b.textContent = theme === 'light' ? '🌙' : '☀️';
}

/* ---------- УТИЛИТЫ ---------- */
const fmt = n => Math.round(n || 0).toLocaleString('ru-RU');
const fmtRate = n => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 2 });

const esc = s => (s ?? '').toString().replace(/[&<>"]/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;'
}[c]));

const digits = s => String(s ?? '').replace(/\D/g, '');

function fmtDigits(s) {
  const d = digits(s).slice(0, 10);
  return d ? Number(d).toLocaleString('ru-RU') : '';
}

function bindMoney(el, onChange) {
  if (!el) return;
  el.addEventListener('input', () => {
    el.value = fmtDigits(el.value);
    if (onChange) onChange();
  });
}

function alertMsg(message) {
  if (tg.showAlert) tg.showAlert(message);
  else alert(message);
}

function askConfirm(text) {
  return new Promise(resolve => {
    if (tg.showConfirm) tg.showConfirm(text, resolve);
    else resolve(confirm(text));
  });
}

function renderFilePreviews(inputEl, previewContainerId, dropLabelId, emptyText) {
  const files = [...(inputEl.files || [])];
  const box = document.getElementById(previewContainerId);
  const label = document.getElementById(dropLabelId);
  const drop = inputEl.closest('.file-drop') || document.querySelector(`[data-for="${inputEl.id}"]`);

  if (!files.length) {
    if (box) { box.innerHTML = ''; box.classList.add('hide'); }
    if (label) label.textContent = emptyText;
    if (drop) drop.classList.remove('has-file');
    return;
  }

  if (drop) drop.classList.add('has-file');
  if (label) {
    label.textContent = files.length === 1
      ? files[0].name
      : `Выбрано фото: ${files.length} шт.`;
  }

  if (box) {
    box.classList.remove('hide');
    box.innerHTML = files.map((file, idx) => {
      const url = URL.createObjectURL(file);
      return `
        <div class="preview-thumb">
          <img src="${url}" onload="URL.revokeObjectURL(this.src)">
          ${files.length > 1 ? `<span>#${idx + 1}</span>` : ''}
        </div>
      `;
    }).join('');
  }
}

function cleanCategoryValue(cat) {
  return String(cat || '').replace(/^#+/, '').trim();
}

function renderTemplatePreview(tpl, sample = {}) {
  const art = sample.article || 'N°00012';
  const cat = esc(cleanCategoryValue(sample.category) || 'Футболка оверсайз');
  const rawPrice = Number(digits(sample.price) || 85000);
  const priceStr = Number.isFinite(rawPrice) && rawPrice > 0
    ? fmt(rawPrice)
    : esc(sample.price || '85 000');
  const sizes = esc(sample.sizes || 'S • M • L • XL');
  const link = String(sample.link || '').trim();

  let html = tpl
    .replace(/\{article\}/g, esc(art))
    .replace(/\{category\}/g, cat)
    .replace(/\{price\}/g, priceStr)
    .replace(/\{sizes\}/g, sizes)
    .replace(/\{link\}/g, esc(link));

  if (link) {
    html += `\n\n\nСсылка на Pin-Duoduo:\n<a href="${esc(link)}">${esc(link)}</a>`;
  }

  return html;
}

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

/* ---------- ФОТО: сжатие и загрузка ---------- */
function compressImage(file, max, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const src = URL.createObjectURL(file);

    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * k);
      canvas.height = Math.round(img.height * k);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(src);
      canvas.toBlob(
        b => b ? resolve(b) : reject(new Error('Не удалось сжать фото')),
        'image/jpeg',
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(src);
      reject(new Error('Не удалось открыть фото'));
    };

    img.src = src;
  });
}

async function uploadFile(file, kind = 'post') {
  if (!file) return null;

  const blob = kind === 'item'
    ? await compressImage(file, 800, 0.7)
    : await compressImage(file, 1280, 0.82);

  const name = Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.jpg';

  const { error } = await db.storage
    .from('photos')
    .upload(name, blob, { contentType: 'image/jpeg' });

  if (error) throw error;

  return {
    name,
    url: db.storage.from('photos').getPublicUrl(name).data.publicUrl
  };
}

async function removeUploaded(names) {
  const list = (names || []).filter(Boolean);
  if (!list.length) return;
  try {
    await db.storage.from('photos').remove(list);
  } catch (_) {}
}

/* ---------- КУРС ЮАНЯ ---------- */
async function fetchCbuRate() {
  const iso = new Date().toISOString().slice(0, 10);
  const r = await fetch('https://cbu.uz/ru/arkhiv-kursov-valyut/json/CNY/' + iso + '/');
  const j = await r.json();
  const row = Array.isArray(j) && j.length ? j[j.length - 1] : null;
  if (!row) throw new Error('empty');
  const v = parseFloat(String(row.Rate).replace(',', '.'));
  const nominal = parseFloat(row.Nominal || 1) || 1;
  if (!(v > 0)) throw new Error('bad');
  return v / nominal;
}

async function fetchMarketRate() {
  const r = await fetch('https://open.er-api.com/v6/latest/CNY');
  const j = await r.json();
  return j.rates.UZS;
}

function paintRate() {
  const el = $('#rate');
  if (!el) return;
  el.innerHTML = rate
    ? `1 ${Y} = <b>${fmtRate(rate)}</b> сум · ${rateSource}${rateTime ? ' · ' + rateTime : ''}`
    : 'курс недоступен';
}

async function loadRate() {
  let r = 0;
  let src = '';

  try { r = await fetchCbuRate(); src = 'ЦБ'; } catch (_) {}
  if (!r) {
    try { r = await fetchMarketRate(); src = 'авто'; } catch (_) {}
  }

  if (r) {
    rate = r;
    rateSource = src;
    const d = new Date();
    rateTime = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    localStorage.setItem('rate', r);
  } else {
    rate = +localStorage.getItem('rate') || 0;
    rateSource = 'сохранён';
    rateTime = '';
  }

  paintRate();
  if (tab === 'stat') render();
}

/* ---------- ДАННЫЕ ---------- */
async function loadData() {
  try {
    const data = await callFn('orders');
    clients = data.clients || [];
    orders = data.orders || [];
  } catch (e) {
    alertMsg('Не удалось загрузить заказы: ' + e.message);
  }
  render();
}

function clientName(id) {
  const c = clients.find(x => x.id === id);
  if (!c) return 'Клиент';
  return c.own_name ||
    (c.username ? '@' + c.username : 'Клиент ' + c.id);
}

/* ---------- НАВИГАЦИЯ ---------- */
function render() {
  document.querySelectorAll('.tab').forEach(b => {
    b.classList.toggle('on', b.dataset.t === tab);
  });

  const title = $('#title');
  const view = $('#view');

  if (tab === 'orders') {
    title.textContent = 'Заказы';
    view.innerHTML = `
      <div class="subtabs">
        <button class="subtab ${orderTab === 'todo' ? 'on' : ''}" data-order-tab="todo">Нужно заказать</button>
        <button class="subtab ${orderTab === 'done' ? 'on' : ''}" data-order-tab="done">Заказано</button>
      </div>
      ${listHtml(orderTab === 'done')}
    `;
    view.querySelectorAll('[data-order-tab]').forEach(b => {
      b.onclick = () => { orderTab = b.dataset.orderTab; render(); };
    });
  }

  if (tab === 'add') {
    title.textContent = 'Добавить заказ';
    view.innerHTML = formHtml();
    bindForm();
  }

  if (tab === 'publish') {
    title.textContent = 'Публикация';
    view.innerHTML = publishHtml();
    bindPublish();
    refreshScheduled();
  }

  if (tab === 'stat') {
    title.textContent = 'Прибыль';
    view.innerHTML = statHtml();
    bindStatCalc();
  }
}

/* ---------- СПИСОК ЗАКАЗОВ ---------- */
function listHtml(done) {
  let html = '';

  orders.forEach(o => {
    const its = (o.items || []).filter(i => !!i.ordered === done);
    if (!its.length) return;
    const qty = its.reduce((s, i) => s + (Number(i.qty) || 0), 0);

    html += `
      <div class="card">
        <div class="row sp">
          <b>${esc(clientName(o.client_id))}</b>
          <span class="badge ${done ? 'g' : ''}">${qty} шт</span>
        </div>
    `;

    its.forEach(i => {
      html += `
        <div class="item">
          ${i.photo_url ? `<img src="${esc(i.photo_url)}">` : ''}
          <div style="flex:1">
            <div class="t">${esc(i.title)} ×${i.qty}</div>
            <div class="m">Размер: ${esc(i.size)} · Цвет: ${esc(i.color)}</div>
            <div class="m">Закупка ${fmt(i.cost_cny)} ${Y} · Клиенту ${fmt(i.price_uzs)} сум</div>
            <div class="row" style="margin-top:6px">
              <button class="ghost" onclick="editItem(${i.id})">Изменить</button>
              <button class="ghost" onclick="delItem(${i.id})">Удалить</button>
            </div>
          </div>
          <input type="checkbox" class="chk"
            ${i.ordered ? 'checked' : ''}
            onchange="toggle(${i.id}, this.checked)">
        </div>
      `;
    });

    html += '</div>';
  });

  return html || '<div class="empty">Пока пусто</div>';
}

async function toggle(id, val) {
  try {
    await callFn('toggleItem', { id, ordered: val });
    await loadData();
  } catch (e) {
    alertMsg(e.message);
  }
}

async function delItem(id) {
  if (!(await askConfirm('Удалить позицию?'))) return;
  try {
    await callFn('deleteItem', { id });
    await loadData();
  } catch (e) {
    alertMsg(e.message);
  }
}

/* ---------- СТАТИСТИКА ---------- */
function statHtml() {
  let costCny = 0;
  let revUzs = 0;
  let n = 0;

  orders.forEach(o => {
    (o.items || []).filter(i => i.ordered).forEach(i => {
      costCny += Number(i.cost_cny || 0) * Number(i.qty || 0);
      revUzs += Number(i.price_uzs || 0) * Number(i.qty || 0);
      n += Number(i.qty || 0);
    });
  });

  const costUzs = costCny * rate;
  const profit = revUzs - costUzs;

  return `
    <div class="card">
      <label>Прибыль по заказанным</label>
      <div class="big ${profit >= 0 ? 'pos' : 'neg'}">${fmt(profit)} сум</div>
      <div class="conv">≈ ${rate ? fmt(profit / rate) : '—'} ${Y}</div>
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
  `;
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
  const opts = clients.map(c =>
    `<option value="${c.id}">${esc(clientName(c.id))}</option>`
  ).join('');

  return `
    <div class="card">
      <label>Клиент</label>
      <select id="cl">
        <option value="">— новый клиент —</option>
        ${opts}
      </select>
      <div id="newc">
        <label>Ник в Телеграме</label>
        <input id="un" placeholder="@username">
        <label>Своё имя для клиента</label>
        <input id="on" placeholder="Например, Азиза джинсы">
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

      <div class="conv" id="hn">Закупка ≈ 0 сум</div>
      <button class="ghost" style="margin-top:10px;width:100%" id="more">+ Добавить в список (ещё размер/цвет)</button>
    </div>

    <div id="dr"></div>
    <button class="main" id="save">Сохранить заказ</button>
  `;
}

function bindForm() {
  $('#cl').onchange = () => {
    $('#newc').classList.toggle('hide', !!$('#cl').value);
  };

  $('#ph').onchange = () => {
    renderFilePreviews($('#ph'), 'phPreview', 'phLabel', 'Нажми, чтобы загрузить картинку');
  };

  $('#cy').oninput = () => {
    $('#hn').textContent = 'Закупка ≈ ' + fmt((+$('#cy').value || 0) * rate) + ' сум за шт';
  };

  bindMoney($('#pu'));
  $('#more').onclick = pushDraft;
  $('#save').onclick = saveOrder;
  drawDraft();
}

async function pushDraft() {
  if (!$('#ti').value.trim()) {
    alertMsg('Впиши название');
    return;
  }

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
      price_uzs: +digits($('#pu').value) || 0
    });

    $('#sz').value = '';
    $('#co').value = '';
    $('#qt').value = 1;
    $('#ph').value = '';
    renderFilePreviews($('#ph'), 'phPreview', 'phLabel', 'Нажми, чтобы загрузить картинку');
    drawDraft();
  } catch (e) {
    alertMsg('Ошибка загрузки фото: ' + e.message);
  }
}

function drawDraft() {
  const d = $('#dr');
  if (!d) return;
  d.innerHTML = draft.map((x, k) => `
    <div class="card row sp">
      <div>
        ${esc(x.title)} ×${x.qty}
        <div class="m">${esc(x.size)} · ${esc(x.color)}</div>
      </div>
      <button class="ghost" onclick="removeDraft(${k})">✕</button>
    </div>
  `).join('');
}

function removeDraft(k) {
  draft.splice(k, 1);
  drawDraft();
}

async function saveOrder() {
  const btn = $('#save');
  try {
    if ($('#ti').value.trim()) await pushDraft();

    if (!draft.length) {
      alertMsg('Добавь хотя бы одну позицию');
      return;
    }

    const cid = +$('#cl').value;
    let newClient = null;

    if (!cid) {
      const un = $('#un').value.replace('@', '').trim();
      const on = $('#on').value.trim();
      if (!un && !on) {
        alertMsg('Укажи ник или имя клиента');
        return;
      }
      newClient = { username: un, ownName: on };
    }

    btn.disabled = true;
    btn.textContent = 'Сохраняю...';

    await callFn('saveOrder', {
      clientId: cid || null,
      newClient,
      items: draft
    });

    draft = [];
    lastPhoto = null;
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

/* ---------- РЕДАКТИРОВАНИЕ Позиции ---------- */
async function editItem(id) {
  let it = null;
  orders.forEach(o => (o.items || []).forEach(i => { if (i.id === id) it = i; }));
  if (!it) return;

  const size = prompt('Размер', it.size || '');
  if (size === null) return;
  const color = prompt('Цвет', it.color || '');
  if (color === null) return;
  const qty = prompt('Количество', it.qty);
  if (qty === null) return;
  const cost = prompt('Закупка, ¥ за шт', it.cost_cny);
  if (cost === null) return;
  const price = prompt('Клиенту, сум за шт', it.price_uzs);
  if (price === null) return;

  try {
    await callFn('editItem', {
      id,
      size,
      color,
      qty: +qty,
      cost_cny: +cost,
      price_uzs: +price
    });
    await loadData();
  } catch (e) {
    alertMsg(e.message);
  }
}

/* ---------- ПУБЛИКАЦИЯ ---------- */
function publishHtml() {
  pubSizes.clear();
  editArticle = null;

  const sizeChips = SIZES.map(s =>
    `<button type="button" class="size-chip" data-size="${s}">${s}</button>`
  ).join('');

  return `
    <div class="subtabs">
      <button class="subtab ${pubTab === 'card' ? 'on' : ''}" data-pub-tab="card">Карточка</button>
      <button class="subtab ${pubTab === 'tpl' ? 'on' : ''}" data-pub-tab="tpl">Шаблон</button>
    </div>

    <div id="pubCard" class="${pubTab === 'card' ? '' : 'hide'}">
      <div class="card">
        <div class="sec">
          <div class="sec-ic">🛍</div>
          <div>
            <div class="sec-t">Новый товар</div>
            <div class="sec-s">Карточка уйдёт в канал и в группу «Товары»</div>
          </div>
        </div>

        <input id="pubPhoto" class="file-input-hidden" type="file" accept="image/*">
        <label for="pubPhoto" class="file-drop" data-for="pubPhoto">
          <div class="file-drop-icon">🖼️</div>
          <div class="file-drop-text">
            <div class="file-drop-title">Главное фото</div>
            <div class="file-drop-sub" id="pubPhotoLabel">Фото не выбрано</div>
          </div>
        </label>
        <div class="preview-strip hide" id="pubPhotoPreview"></div>

        <label>Категория</label>
        <input id="pubCategory" placeholder="Например: коженка">

        <label>Цена, сум</label>
        <input id="pubPrice" inputmode="numeric" autocomplete="off" placeholder="160 000">
        <div class="price-hint" id="pubPriceHint"></div>

        <label>Размеры (нажми, чтобы выбрать)</label>
        <div class="size-row">${sizeChips}</div>

        <label>Ссылка на Pin-Duoduo (только для группы «Товары»)</label>
        <input id="pubLink" type="url" placeholder="https://...">

        <label>⏰ Опубликовать позже (оставь пустым — уйдёт сразу)</label>
        <input id="schedAt" type="datetime-local" min="${toLocalInput(new Date(Date.now() + 60000))}">

        <button class="main" id="publishBtn">Опубликовать карточку</button>
      </div>

      <div class="card">
        <div class="sec">
          <div class="sec-ic">⏰</div>
          <div>
            <div class="sec-t">Запланированные</div>
            <div class="sec-s">Уйдут сами по таймеру. Можно ускорить или отменить</div>
          </div>
        </div>
        <div id="schedList"><div class="m">Загружаю…</div></div>
      </div>

      <div class="card">
        <div class="sec">
          <div class="sec-ic">✏️</div>
          <div>
            <div class="sec-t">Редактировать пост</div>
            <div class="sec-s">Меняет текст в канале и в группе «Товары»</div>
          </div>
        </div>

        <div class="row" style="align-items:flex-end">
          <div style="flex:1">
            <label>Артикул поста</label>
            <input id="edArticle" inputmode="numeric" placeholder="Например, 02970">
          </div>
          <button class="ghost" id="edLoadBtn">Загрузить</button>
        </div>

        <div id="edFields" class="hide">
          <div class="m" id="edStatus"></div>
          <label>Категория</label>
          <input id="edCat">
          <label>Цена, сум</label>
          <input id="edPrice" inputmode="numeric">
          <label>Размеры (через пробел или •)</label>
          <input id="edSizes" placeholder="S • M • L • XL">
          <label>Ссылка Pin-Duoduo (пусто — убрать из группы)</label>
          <input id="edLink" type="url" placeholder="https://...">
          <button class="main" id="edSaveBtn">Сохранить изменения</button>
        </div>
      </div>

      <details class="card fold">
        <summary>👁 Как будет выглядеть пост</summary>
        <div class="tpl-box" id="cardPreview"></div>
      </details>

      <div class="card">
        <div class="sec">
          <div class="sec-ic">🎨</div>
          <div>
            <div class="sec-t">Расцветки</div>
            <div class="sec-s">Последний артикул:
              <b id="publishedArticle">${lastPublishedArticle ? 'N°' + String(lastPublishedArticle).padStart(5, '0') : '—'}</b>
            </div>
          </div>
        </div>

        <div class="note">
          <div>💬</div>
          <div>Фото расцветок появятся в комментариях под постом в канале и закрепятся. В группу «Товары» они не отправляются.</div>
        </div>

        <input id="colorPhotos" class="file-input-hidden" type="file" accept="image/*" multiple>
        <label for="colorPhotos" class="file-drop" data-for="colorPhotos">
          <div class="file-drop-icon">🎨</div>
          <div class="file-drop-text">
            <div class="file-drop-title">Выбрать фото расцветок</div>
            <div class="file-drop-sub" id="colorPhotosLabel">Можно сразу несколько</div>
          </div>
        </label>
        <div class="preview-strip hide" id="colorPhotosPreview"></div>

        <button class="main" id="sendColorsBtn">Отправить в комментарии</button>
        <div class="conv" id="colorStatus">Сначала опубликуй карточку, потом выбери фото расцветок.</div>
      </div>
    </div>

    <div id="pubTpl" class="${pubTab === 'tpl' ? '' : 'hide'}">
      <div class="card">
        <div class="sec">
          <div class="sec-ic">📝</div>
          <div>
            <div class="sec-t">Шаблон поста</div>
            <div class="sec-s">Меняешь здесь, и все следующие посты выходят по новому тексту</div>
          </div>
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
    </div>
  `;
}

function nextArticleLabel() {
  return lastPublishedArticle
    ? 'N°' + String(lastPublishedArticle + 1).padStart(5, '0')
    : 'N°02970';
}

function updateCardPreview() {
  const box = $('#cardPreview');
  if (!box) return;
  box.innerHTML = renderTemplatePreview(postTemplate, {
    article: nextArticleLabel(),
    category: $('#pubCategory')?.value.trim(),
    price: digits($('#pubPrice')?.value),
    sizes: SIZES.filter(s => pubSizes.has(s)).join(' • '),
    link: $('#pubLink')?.value.trim()
  });
}

function updateTplPreview() {
  const box = $('#tplPreview');
  if (!box) return;
  box.innerHTML = renderTemplatePreview($('#tplInput').value, { article: nextArticleLabel() });
}

function updatePriceHint() {
  const hint = $('#pubPriceHint');
  if (!hint) return;
  const d = digits($('#pubPrice').value);
  hint.classList.remove('warn');

  if (!d) { hint.textContent = ''; return; }

  const n = Number(d);
  if (n < 1000) {
    hint.classList.add('warn');
    hint.textContent = '⚠️ ' + fmt(n) + ' сум. Это точно не 1000 и больше? Проверь нули.';
  } else {
    hint.textContent = '= ' + fmt(n) + ' сум';
  }
}

function bindPublish() {
  document.querySelectorAll('[data-pub-tab]').forEach(b => {
    b.onclick = () => {
      pubTab = b.dataset.pubTab;
      document.querySelectorAll('[data-pub-tab]').forEach(x => {
        x.classList.toggle('on', x.dataset.pubTab === pubTab);
      });
      $('#pubCard').classList.toggle('hide', pubTab !== 'card');
      $('#pubTpl').classList.toggle('hide', pubTab !== 'tpl');
    };
  });

  /* форма карточки */
  bindMoney($('#pubPrice'), () => {
    updatePriceHint();
    updateCardPreview();
  });

  document.querySelectorAll('.size-chip').forEach(chip => {
    chip.onclick = () => {
      const s = chip.dataset.size;
      if (pubSizes.has(s)) pubSizes.delete(s);
      else pubSizes.add(s);
      chip.classList.toggle('on', pubSizes.has(s));
      updateCardPreview();
    };
  });

  ['pubCategory', 'pubLink'].forEach(id => {
    $('#' + id).addEventListener('input', updateCardPreview);
  });

  $('#pubPhoto').onchange = () => {
    renderFilePreviews($('#pubPhoto'), 'pubPhotoPreview', 'pubPhotoLabel', 'Фото не выбрано');
  };

  $('#colorPhotos').onchange = () => {
    renderFilePreviews($('#colorPhotos'), 'colorPhotosPreview', 'colorPhotosLabel', 'Можно сразу несколько');
  };

  $('#publishBtn').onclick = publishCard;
  $('#sendColorsBtn').onclick = sendColors;

  /* редактирование поста */
  bindMoney($('#edPrice'));
  $('#edLoadBtn').onclick = loadEdit;
  $('#edSaveBtn').onclick = saveEdit;

  /* вкладка шаблона */
  $('#tplInput').oninput = updateTplPreview;

  document.querySelectorAll('.chip[data-tag]').forEach(chip => {
    chip.onclick = () => {
      const ta = $('#tplInput');
      const tag = chip.dataset.tag;
      const start = ta.selectionStart ?? ta.value.length;
      const end = ta.selectionEnd ?? ta.value.length;
      ta.value = ta.value.slice(0, start) + tag + ta.value.slice(end);
      ta.focus();
      ta.selectionStart = ta.selectionEnd = start + tag.length;
      updateTplPreview();
    };
  });

  $('#saveTplBtn').onclick = async () => {
    const btn = $('#saveTplBtn');
    btn.disabled = true;
    btn.textContent = 'Сохраняю...';
    try {
      await callFn('saveTemplate', { template: $('#tplInput').value });
      const clean = $('#tplInput').value.trim() || DEFAULT_TEMPLATE;
      postTemplate = clean;
      localStorage.setItem('post_template', clean);
      updateTplPreview();
      updateCardPreview();
      alertMsg('Шаблон сохранён');
    } catch (e) {
      alertMsg('Ошибка сохранения шаблона: ' + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Сохранить шаблон';
    }
  };

  $('#resetTplBtn').onclick = () => {
    $('#tplInput').value = DEFAULT_TEMPLATE;
    updateTplPreview();
  };

  updateCardPreview();
  updateTplPreview();
}

/* ---------- ЗАПЛАНИРОВАННЫЕ ---------- */
async function refreshScheduled() {
  try {
    const d = await callFn('listScheduled');
    schedItems = d.items || [];
  } catch (_) {
    const box = $('#schedList');
    if (box) box.innerHTML = '<div class="m">Список не загрузился</div>';
    return;
  }
  paintSchedList();
}

function paintSchedList() {
  const box = $('#schedList');
  if (!box) return;

  if (!schedItems.length) {
    box.innerHTML = '<div class="m">Запланированных публикаций нет</div>';
    return;
  }

  const now = Date.now();
  box.innerHTML = schedItems.map(s => {
    const dt = new Date(s.scheduled_at);
    const when = dt.toLocaleString('ru-RU', {
      day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit'
    });

    let state = '';
    if (s.status === 'failed') {
      state = `<div class="err-text">❌ ${esc(s.last_error || 'Ошибка публикации')} · попыток: ${s.attempts}</div>`;
    } else if (dt.getTime() <= now) {
      state = '<div class="count">🚀 сейчас публикуется…</div>';
    } else {
      state = `<div class="count">⏳ через ${fmtDuration(dt.getTime() - now)}</div>`;
    }

    const fireBtn = (s.status === 'pending' || s.status === 'failed')
      ? `<button class="ghost" onclick="fireNow(${s.id})">${s.status === 'failed' ? 'Ещё раз' : 'Сейчас'}</button>`
      : '';

    return `
      <div class="sched-item">
        <div class="row sp">
          <div style="flex:1;min-width:0">
            <div class="sched-time">${esc(s.category)} · ${fmt(+digits(s.price))} сум</div>
            <div class="m">${when} · ${esc(s.sizes || '')}</div>
            ${state}
          </div>
          <span class="badge ${s.status === 'failed' ? '' : 'g'}">${s.status === 'failed' ? 'ошибка' : 'ждёт'}</span>
        </div>
        <div class="mini-row">
          ${fireBtn}
          <button class="ghost" onclick="cancelSched(${s.id})">Отменить</button>
        </div>
      </div>
    `;
  }).join('');
}

async function fireNow(id) {
  try {
    const r = await callFn('fire', { id });
    if (r.article) {
      lastPublishedArticle = Number(r.article);
      const el = $('#publishedArticle');
      if (el) el.textContent = 'N°' + String(lastPublishedArticle).padStart(5, '0');
    }
    await refreshScheduled();
    const num = 'N°' + String(r.article).padStart(5, '0');
    alertMsg(r.group_error
      ? 'Карточка ' + num + ' в канале, но в «Товары» не ушла: ' + r.group_error
      : 'Карточка ' + num + ' опубликована!');
  } catch (e) {
    await refreshScheduled();
    alertMsg('Не получилось (' + e.message + '). Система попробует снова автоматически.');
  }
}

async function cancelSched(id) {
  const ok = await askConfirm('Отменить запланированную публикацию?');
  if (!ok) return;
  try {
    await callFn('unschedule', { id });
    await refreshScheduled();
    alertMsg('Публикация отменена');
  } catch (e) {
    alertMsg(e.message);
  }
}

/* ---------- РЕДАКТИРОВАНИЕ ПОСТА ---------- */
async function loadEdit() {
  const art = Number(digits($('#edArticle')?.value));
  if (!art) {
    alertMsg('Введи артикул, например 02970');
    return;
  }
  try {
    const p = await callFn('postInfo', { article: art });
    editArticle = art;
    $('#edCat').value = p.category || '';
    $('#edPrice').value = p.price ? digits(p.price) : '';
    $('#edSizes').value = p.sizes || '';
    $('#edLink').value = p.link || '';
    $('#edFields').classList.remove('hide');
    $('#edStatus').textContent = p.hasGroup
      ? 'N°' + String(art).padStart(5, '0') + ' · канал и группа «Товары»'
      : 'N°' + String(art).padStart(5, '0') + ' · только канал (групповой копии нет)';
  } catch (e) {
    alertMsg(e.message);
  }
}

async function saveEdit() {
  if (!editArticle) return;
  const btn = $('#edSaveBtn');
  btn.disabled = true;
  btn.textContent = 'Сохраняю...';
  try {
    const r = await callFn('edit', {
      article: editArticle,
      category: $('#edCat').value.trim(),
      price: digits($('#edPrice').value),
      sizes: $('#edSizes').value.trim(),
      link: $('#edLink').value.trim()
    });
    alertMsg(r.group_error
      ? 'Канал обновлён, но группа: ' + r.group_error
      : 'Пост обновлён!');
  } catch (e) {
    alertMsg('Ошибка: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Сохранить изменения';
  }
}

/* ---------- ПУБЛИКАЦИЯ: ОТПРАВКА ---------- */
function resetPublishForm() {
  $('#pubPhoto').value = '';
  renderFilePreviews($('#pubPhoto'), 'pubPhotoPreview', 'pubPhotoLabel', 'Фото не выбрано');
  $('#pubCategory').value = '';
  $('#pubPrice').value = '';
  $('#pubLink').value = '';
  $('#schedAt').value = '';
  pubSizes.clear();
  document.querySelectorAll('.size-chip').forEach(c => c.classList.remove('on'));
  updatePriceHint();
  updateCardPreview();
}

async function publishCard() {
  const button = $('#publishBtn');
  const file = $('#pubPhoto').files[0];
  const category = $('#pubCategory').value.trim();
  const price = digits($('#pubPrice').value);
  const sizes = SIZES.filter(s => pubSizes.has(s)).join(' • ');
  const link = $('#pubLink').value.trim();

  const atStr = $('#schedAt').value;
  const when = atStr ? new Date(atStr) : null;

  if (when && (!Number.isFinite(when.getTime()) || when.getTime() < Date.now() + 60000)) {
    alertMsg('Выбери время не раньше, чем через минуту');
    return;
  }

  if (!file || !category || !price || !sizes) {
    alertMsg('Выбери главное фото, укажи категорию, цену и хотя бы один размер');
    return;
  }

  const timeStr = when.toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
  });

  const ok = await askConfirm(when
    ? 'Запланировать публикацию на ' + timeStr + '?\n\nЦена: ' + fmt(Number(price)) + ' сум\nРазмеры: ' + sizes
    : 'Цена: ' + fmt(Number(price)) + ' сум\nРазмеры: ' + sizes + '\n\nОпубликовать?');
  if (!ok) return;

  button.disabled = true;
  button.textContent = when ? 'Запланировываем...' : 'Публикуем...';

  let uploaded = null;

  try {
    uploaded = await uploadFile(file, 'post');
    const payload = {
      category, price, sizes, link,
      photoUrl: uploaded.url,
      template: postTemplate
    };

    if (when) {
      await callFn('schedule', { ...payload, scheduledAt: when.toISOString() });
      resetPublishForm();
      await refreshScheduled();
      alertMsg('Запланировано на ' + timeStr + ' 🕒');
    } else {
      const result = await callFn('publish', payload);
      lastPublishedArticle = Number(result.article);
      $('#publishedArticle').textContent =
        'N°' + String(lastPublishedArticle).padStart(5, '0');
      $('#colorStatus').textContent =
        'Карточка опубликована. Теперь можно добавить фото расцветок.';
      resetPublishForm();

      const num = 'N°' + String(lastPublishedArticle).padStart(5, '0');
      alertMsg(result.group_error
        ? 'Карточка ' + num + ' в канале, но в «Товары» не ушла: ' + result.group_error
        : 'Карточка ' + num + ' опубликована!');
    }
  } catch (e) {
    await removeUploaded([uploaded && uploaded.name]);
    alertMsg('Ошибка: ' + e.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Опубликовать карточку';
  }
}

/* ---------- РАСЦВЕТКИ (С ЗАКРЕПЛЕНИЕМ) ---------- */
async function sendColors() {
  if (!lastPublishedArticle) {
    alertMsg('Сначала опубликуй карточку');
    return;
  }

  const files = [...$('#colorPhotos').files];
  if (!files.length) {
    alertMsg('Выбери фотографии расцветок');
    return;
  }

  const button = $('#sendColorsBtn');
  const status = $('#colorStatus');

  button.disabled = true;
  status.textContent = 'Загружаю фотографии...';

  let uploaded = [];

  try {
    uploaded = await Promise.all(files.map(f => uploadFile(f, 'post')));
    status.textContent = 'Отправляю и закрепляю...';

    const r = await callFn('colors', {
      article: lastPublishedArticle,
      photos: uploaded.map(u => u.url)
    });

    $('#colorPhotos').value = '';
    renderFilePreviews($('#colorPhotos'), 'colorPhotosPreview', 'colorPhotosLabel', 'Можно сразу несколько');

    status.textContent = 'Готово: отправлено ' + r.sent + ', закреплено ' + r.pinned + '.';
    if (r.pin_error) {
      status.textContent += ' (' + r.pin_error + ')';
      alertMsg('Фото отправлено, но не закреплено: ' + r.pin_error + '. Дай боту права админа с закреплением в группе комментариев.');
    } else {
      alertMsg('Фотографии расцветок отправлены и закреплены!');
    }
  } catch (e) {
    await removeUploaded(uploaded.map(u => u.name));
    status.textContent = e.message;
    alertMsg('Не удалось отправить расцветки: ' + e.message);
  } finally {
    button.disabled = false;
  }
}

/* ---------- СТАРТ ---------- */
async function boot() {
  try {
    const last = await callFn('lastArticle');
    if (last.article) lastPublishedArticle = last.article;
  } catch (_) {}

  try {
    const t = await callFn('getTemplate');
    if (t.template) {
      postTemplate = t.template;
      localStorage.setItem('post_template', postTemplate);
    }
  } catch (_) {}

  await loadData();
}

document.querySelectorAll('.tab').forEach(b => {
  b.onclick = () => {
    tab = b.dataset.t;
    render();
  };
});

$('#themeBtn').onclick = () => {
  theme = theme === 'light' ? 'dark' : 'light';
  localStorage.setItem('theme', theme);
  applyTheme();
};

$('#rate').onclick = () => loadRate();

applyTheme();

// курс: при запуске, каждые 10 минут и при возвращении в приложение
setInterval(loadRate, 10 * 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    loadRate();
    if (tab === 'publish') refreshScheduled();
  }
});

// резервный таймер: пока приложение открыто, само запускает наступившие посты
// (основной запуск — на сервере, это страховка)
setInterval(async () => {
  if (document.visibilityState !== 'visible') return;
  try {
    const d = await callFn('listScheduled');
    const items = d.items || [];
    if (tab === 'publish') {
      schedItems = items;
      paintSchedList();
    }
    const now = Date.now();
    const due = items.find(x => x.status === 'pending' && new Date(x.scheduled_at).getTime() <= now);
    if (due) await callFn('fire', { id: due.id });
  } catch (_) {}
}, 20000);

boot().catch(e => alertMsg('Ошибка запуска: ' + e.message));
loadRate();
