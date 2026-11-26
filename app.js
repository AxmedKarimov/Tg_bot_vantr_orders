/* ---------- 1️⃣  Инициализация ---------- */
const SUPABASE_URL = 'https://oabfhrabmszvtciassfs.supabase.co';   // <-- ваш Project URL (без /rest/v1/)
const SUPABASE_KEY = 'sb_publishable_s7wXxo6hK27X_4u5WQf5HA_UG_4V_l5'; // <-- ваш anon‑public key
const ADMIN_IDS = [7279916060];                                   // <-- ваш Telegram ID (число)

const tg = window.Telegram.WebApp;
tg.ready(); tg.expand();
tg.setHeaderColor('#121214'); tg.setBackgroundColor('#121214');
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = s => document.querySelector(s);
let tab = 'todo', rate = 0, orders = [], clients = [], draft = [];

/* ---------- 2️⃣  Проверка доступа ---------- */
const me = tg.initDataUnsafe && tg.initDataUnsafe.user;
if (!me || !ADMIN_IDS.includes(me.id)) {
  document.body.innerHTML = '<div class="empty">Нет доступа</div>';
  throw new Error('denied');
}

/* ---------- 3️⃣  Утилиты ---------- */
const fmt = n => Math.round(n).toLocaleString('ru-RU');
const esc = s => (s || '').toString().replace(/[&<>"]/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'
}[c]));

async function loadRate() {
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/CNY');
    const j = await r.json();
    rate = j.rates.UZS;
    localStorage.setItem('rate', rate);
  } catch (e) { rate = +localStorage.getItem('rate') || 0; }
  $('#rate').textContent = rate ? '1 ¥ = ' + fmt(rate) + ' сум (автокурс)' : 'курс недоступен';
}

async function loadData() {
  const c = await db.from('clients').select('*').order('id');
  clients = c.data || [];
  const o = await db.from('orders').select('*, items(*)').order('id', {ascending: false});
  orders = o.data || [];
  render();
}

function clientName(id) {
  const c = clients.find(x => x.id === id);
  if (!c) return 'Клиент';
  return c.own_name || (c.username ? '@' + c.username : 'Клиент ' + c.id);
}

/* ---------- 4️⃣  Рендеринг ---------- */
function render() {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  const v = $('#view');
  if (tab === 'todo') v.innerHTML = listHtml(false);
  if (tab === 'done') v.innerHTML = listHtml(true);
  if (tab === 'add') v.innerHTML = formHtml();
  if (tab === 'stat') v.innerHTML = statHtml();
  if (tab === 'add') bindForm();
}

/* ---------- 5️⃣  Список заказов ---------- */
function listHtml(done) {
  let html = '';
  orders.forEach(o => {
    const its = (o.items || []).filter(i => !!i.ordered === done);
    if (!its.length) return;
    const qty = its.reduce((s, i) => s + i.qty, 0);
    html += '<div class="card"><div class="row sp"><b>' + esc(clientName(o.client_id)) + '</b><span class="badge' + (done ? ' g' : '') + '">' + qty + ' шт</span></div>';
    its.forEach(i => {
      html += '<div class="item">' + (i.photo_url ? '<img src="' + esc(i.photo_url) + '">' : '') +
        '<div style="flex:1"><div class="t">' + esc(i.title) + ' ×' + i.qty + '</div>' +
        '<div class="m">Размер: ' + esc(i.size) + ' · Цвет: ' + esc(i.color) + '</div>' +
        '<div class="m">Закупка ' + i.cost_cny + ' ¥ · Клиенту ' + fmt(i.price_uzs) + ' сум</div>' +
        '<div class="row" style="margin-top:6px"><button class="ghost" onclick="editItem(' + i.id + ')">Изменить</button>' +
        '<button class="ghost" onclick="delItem(' + i.id + ')">Удалить</button></div></div>' +
        '<input type="checkbox" class="chk" ' + (i.ordered ? 'checked' : '') + ' onchange="toggle(' + i.id + ', this.checked)"></div>';
    });
    html += '</div>';
  });
  return html || '<div class="empty">Пока пусто</div>';
}

/* ---------- 6️⃣  Управление позициями ---------- */
async function toggle(id, val) {
  await db.from('items').update({ordered: val}).eq('id', id);
  loadData();
}
async function delItem(id) {
  if (!confirm('Удалить позицию?')) return;
  await db.from('items').delete().eq('id', id);
  loadData();
}

/* ---------- 7️⃣  Статистика ---------- */
function statHtml() {
  let costCny = 0, revUzs = 0, n = 0;
  orders.forEach(o => (o.items || []).filter(i => i.ordered).forEach(i => {
    costCny += i.cost_cny * i.qty; revUzs += i.price_uzs * i.qty; n += i.qty;
  }));
  const costUzs = costCny * rate, profit = revUzs - costUzs;
  return '<div class="card"><label>Прибыль по заказанным</label><div class="big ' + (profit >= 0 ? 'pos' : 'neg') + '">' + fmt(profit) + ' сум</div>' +
    '<div class="conv">≈ ' + (rate ? fmt(profit / rate) : '—') + ' ¥</div></div>' +
    '<div class="g2"><div class="card"><label>Выручка</label><div><b>' + fmt(revUzs) + '</b> сум</div></div>' +
    '<div class="card"><label>Закупка</label><div><b>' + fmt(costCny) + '</b> ¥</div></div></div>' +
    '<div class="card"><label>Штук заказано</label><div class="big">' + n + '</div></div>' +
    '<div class="card"><label>Калькулятор</label><input id="cc" type="number" placeholder="Сумма в юанях" oninput="calc()"><div class="conv" id="cr">= 0 сум</div>' +
    '<input id="cu" type="number" placeholder="Сумма в сумах" oninput="calc2()"><div class="conv" id="cr2">= 0 ¥</div></div>';
}
function calc() { $('#cr').textContent = '= ' + fmt((+$('#cc').value || 0) * rate) + ' сум'; }
function calc2() { $('#cr2').textContent = '= ' + (rate ? ((+$('#cu').value || 0) / rate).toFixed(1) : 0) + ' ¥'; }

/* ---------- 8️⃣  Форма создания заказа ---------- */
function formHtml() {
  const opts = clients.map(c => '<option value="' + c.id + '">' + esc(clientName(c.id)) + '</option>').join('');
  return '<div class="card"><label>Клиент</label><select id="cl"><option value="">— новый клиент —</option>' + opts + '</select>' +
    '<div id="newc"><label>Ник в Телеграме</label><input id="un" placeholder="@username">' +
    '<label>Своё имя для клиента (по желанию)</label><input id="on" placeholder="например, Азиза джинсы"></div></div>' +
    '<div class="card"><label>Фото</label><input id="ph" type="file" accept="image/*">' +
    '<label>Название</label><input id="ti" placeholder="Джинсы">' +
    '<div class="g2"><div><label>Размер</label><input id="sz"></div><div><label>Цвет</label><input id="co"></div></div>' +
    '<div class="g2"><div><label>Кол-во</label><input id="qt" type="number" value="1" min="1"></div><div></div></div>' +
    '<div class="g2"><div><label>Закупка, ¥ за шт</label><input id="cy" type="number" oninput="hint()"></div>' +
    '<div><label>Клиенту, сум за шт</label><input id="pu" type="number"></div></div>' +
    '<div class="conv" id="hn">Закупка ≈ 0 сум</div>' +
    '<button class="ghost" style="margin-top:10px;width:100%" id="more">+ Добавить в список (ещё размер/цвет)</button></div>' +
    '<div id="dr"></div><button class="main" id="save">Сохранить заказ</button>';
}
function hint() { $('#hn').textContent = 'Закупка ≈ ' + fmt((+$('#cy').value || 0) * rate) + ' сум за шт'; }

/* ---------- 9️⃣  Привязка формы ---------- */
function bindForm() {
  $('#cl').onchange = () => { $('#newc').classList.toggle('hide', !!$('#cl').value); };
  $('#more').onclick = async () => { await pushDraft(); };
  $('#save').onclick = saveOrder;
  drawDraft();
}

/* ---------- 🔟  Загрузка фото ---------- */
async function uploadPhoto() {
  const f = $('#ph').files[0];
  if (!f) return null;
  const name = Date.now() + '_' + f.name.replace(/[^a-zA-Z0-9.]/g, '');
  const r = await db.storage.from('photos').upload(name, f);
  if (r.error) return null;
  return db.storage.from('photos').getPublicUrl(name).data.publicUrl;
}

/* ---------- 1️⃣1️⃣  Черновик (черновик позиции) ---------- */
let lastPhoto = null;
async function pushDraft() {
  if (!$('#ti').value) { tg.showAlert('Впиши название'); return; }
  const url = (await uploadPhoto()) || lastPhoto;
  lastPhoto = url;
  draft.push({photo_url: url, title: $('#ti').value, size: $('#sz').value, color: $('#co').value,
    qty: +$('#qt').value || 1, cost_cny: +$('#cy').value || 0, price_uzs: +$('#pu').value || 0});
  $('#sz').value = ''; $('#co').value = ''; $('#qt').value = 1;
  drawDraft();
}
function drawDraft() {
  const d = $('#dr'); if (!d) return;
  d.innerHTML = draft.map((x, k) => '<div class="card row sp"><div>' + esc(x.title) + ' ×' + x.qty + '<div class="m" style="font-size:12px;color:var(--mute)">' + esc(x.size) + ' · ' + esc(x.color) + '</div></div><button class="ghost" onclick="draft.splice(' + k + ',1);drawDraft()">✕</button></div>').join('');
}

/* ---------- 1️⃣2️⃣  Сохранение заказа ---------- */
async function saveOrder() {
  if ($('#ti').value) await pushDraft();
  if (!draft.length) { tg.showAlert('Добавь хотя бы одну позицию'); return; }
  let cid = +$('#cl').value;
  if (!cid) {
    const un = $('#un').value.replace('@', '').trim(), on = $('#on').value.trim();
    if (!un && !on) { tg.showAlert('Укажи ник или своё имя клиента'); return; }
    const r = await db.from('clients').insert({username: un, own_name: on}).select().single();
    cid = r.data.id;
  }
  const o = await db.from('orders').insert({client_id: cid}).select().single();
  await db.from('items').insert(draft.map(x => ({...x, order_id: o.data.id})));
  draft = []; lastPhoto = null; tab = 'todo';
  loadData();
}

/* ---------- 1️⃣3️⃣  Редактирование позиции ---------- */
async function editItem(id) {
  let it = null;
  orders.forEach(o => (o.items || []).forEach(i => { if (i.id === id) it = i; }));
  const size = prompt('Размер', it.size); if (size === null) return;
  const color = prompt('Цвет', it.color); if (color === null) return;
  const qty = prompt('Количество', it.qty); if (qty === null) return;
  const cost = prompt('Закупка, ¥ за шт', it.cost_cny); if (cost === null) return;
  const price = prompt('Клиенту, сум за шт', it.price_uzs); if (price === null) return;
  await db.from('items').update({size, color, qty: +qty, cost_cny: +cost, price_uzs: +price}).eq('id', id);
  loadData();
}

/* ---------- 1️⃣4️⃣  Обработчики табов ---------- */
document.querySelectorAll('.tab').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); });
loadRate().then(loadData);
