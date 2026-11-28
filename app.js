/* ---------- ИНИЦИАЛИЗАЦИЯ ---------- */
const SUPABASE_URL = 'https://oabfhrabmszvtciassfs.supabase.co';
const SUPABASE_KEY = 'sb_publishable_s7wXxo6hK27X_4u5WQf5HA_UG_4V_l5';
const ADMIN_IDS = [7279916060];

const tg = window.Telegram.WebApp;
tg.ready();
tg.expand();
tg.setHeaderColor('#121214');
tg.setBackgroundColor('#121214');

const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = s => document.querySelector(s);

let tab = 'orders';
let orderTab = 'todo';
let rate = 0;
let orders = [];
let clients = [];
let draft = [];
let lastPhoto = null;
let lastPublishedArticle = null;
let lastColorUrls = [];

const me = tg.initDataUnsafe && tg.initDataUnsafe.user;

if (!me || !ADMIN_IDS.includes(me.id)) {
  document.body.innerHTML = '<div class="empty">Нет доступа</div>';
  throw new Error('denied');
}

/* ---------- УТИЛИТЫ ---------- */
const fmt = n => Math.round(n || 0).toLocaleString('ru-RU');

const esc = s => (s ?? '').toString().replace(/[&<>"]/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;'
}[c]));

function alertMsg(message) {
  if (tg.showAlert) tg.showAlert(message);
  else alert(message);
}

async function loadRate() {
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/CNY');
    const j = await r.json();
    rate = j.rates.UZS;
    localStorage.setItem('rate', rate);
  } catch (e) {
    rate = +localStorage.getItem('rate') || 0;
  }

  $('#rate').textContent = rate
    ? '1 ¥ = ' + fmt(rate) + ' сум (автокурс)'
    : 'курс недоступен';
}

async function loadData() {
  const c = await db.from('clients').select('*').order('id');
  clients = c.data || [];

  const o = await db
    .from('orders')
    .select('*, items(*)')
    .order('id', { ascending: false });

  orders = o.data || [];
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
        <button class="subtab ${orderTab === 'todo' ? 'on' : ''}" data-order-tab="todo">
          Нужно заказать
        </button>
        <button class="subtab ${orderTab === 'done' ? 'on' : ''}" data-order-tab="done">
          Заказано
        </button>
      </div>
      ${listHtml(orderTab === 'done')}
    `;

    view.querySelectorAll('[data-order-tab]').forEach(b => {
      b.onclick = () => {
        orderTab = b.dataset.orderTab;
        render();
      };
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
            <div class="m">
              Закупка ${fmt(i.cost_cny)} ¥ · Клиенту ${fmt(i.price_uzs)} сум
            </div>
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
  const { error } = await db.from('items')
    .update({ ordered: val })
    .eq('id', id);

  if (error) return alertMsg(error.message);
  await loadData();
}

async function delItem(id) {
  if (!confirm('Удалить позицию?')) return;

  const { error } = await db.from('items').delete().eq('id', id);
  if (error) return alertMsg(error.message);

  await loadData();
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
      <div class="conv">≈ ${rate ? fmt(profit / rate) : '—'} ¥</div>
    </div>
    <div class="g2">
      <div class="card">
        <label>Выручка</label>
        <div><b>${fmt(revUzs)}</b> сум</div>
      </div>
      <div class="card">
        <label>Закупка</label>
        <div><b>${fmt(costCny)}</b> ¥</div>
      </div>
    </div>
    <div class="card">
      <label>Штук заказано</label>
      <div class="big">${n}</div>
    </div>
    <div class="card">
      <label>Калькулятор</label>
      <input id="cc" type="number" placeholder="Сумма в юанях">
      <div class="conv" id="cr">= 0 сум</div>
      <input id="cu" type="number" placeholder="Сумма в сумах">
      <div class="conv" id="cr2">= 0 ¥</div>
    </div>
  `;
}

function bindStatCalc() {
  $('#cc')?.addEventListener('input', () => {
    $('#cr').textContent =
      '= ' + fmt((+$('#cc').value || 0) * rate) + ' сум';
  });

  $('#cu')?.addEventListener('input', () => {
    $('#cr2').textContent =
      '= ' + (rate ? ((+$('#cu').value || 0) / rate).toFixed(1) : 0) + ' ¥';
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
      <label>Фото</label>
      <input id="ph" type="file" accept="image/*">

      <label>Название</label>
      <input id="ti" placeholder="Джинсы">

      <div class="g2">
        <div>
          <label>Размер</label>
          <input id="sz">
        </div>
        <div>
          <label>Цвет</label>
          <input id="co">
        </div>
      </div>

      <div class="g2">
        <div>
          <label>Кол-во</label>
          <input id="qt" type="number" value="1" min="1">
        </div>
        <div></div>
      </div>

      <div class="g2">
        <div>
          <label>Закупка, ¥ за шт</label>
          <input id="cy" type="number">
        </div>
        <div>
          <label>Клиенту, сум за шт</label>
          <input id="pu" type="number">
        </div>
      </div>

      <div class="conv" id="hn">Закупка ≈ 0 сум</div>
      <button class="ghost" style="margin-top:10px;width:100%" id="more">
        + Добавить в список (ещё размер/цвет)
      </button>
    </div>

    <div id="dr"></div>
    <button class="main" id="save">Сохранить заказ</button>
  `;
}

function bindForm() {
  $('#cl').onchange = () => {
    $('#newc').classList.toggle('hide', !!$('#cl').value);
  };

  $('#cy').oninput = () => {
    $('#hn').textContent =
      'Закупка ≈ ' + fmt((+$('#cy').value || 0) * rate) + ' сум за шт';
  };

  $('#more').onclick = pushDraft;
  $('#save').onclick = saveOrder;

  drawDraft();
}

async function uploadFile(file) {
  if (!file) return null;

  const name = Date.now() + '_' +
    file.name.replace(/[^a-zA-Z0-9._-]/g, '');

  const { error } = await db.storage
    .from('photos')
    .upload(name, file);

  if (error) throw error;

  return db.storage.from('photos').getPublicUrl(name).data.publicUrl;
}

async function pushDraft() {
  if (!$('#ti').value.trim()) {
    alertMsg('Впиши название');
    return;
  }

  try {
    const file = $('#ph').files[0];
    const url = (await uploadFile(file)) || lastPhoto;
    lastPhoto = url;

    draft.push({
      photo_url: url,
      title: $('#ti').value.trim(),
      size: $('#sz').value.trim(),
      color: $('#co').value.trim(),
      qty: +$('#qt').value || 1,
      cost_cny: +$('#cy').value || 0,
      price_uzs: +$('#pu').value || 0
    });

    $('#sz').value = '';
    $('#co').value = '';
    $('#qt').value = 1;
    $('#ph').value = '';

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
  try {
    if ($('#ti').value.trim()) await pushDraft();

    if (!draft.length) {
      alertMsg('Добавь хотя бы одну позицию');
      return;
    }

    let cid = +$('#cl').value;

    if (!cid) {
      const un = $('#un').value.replace('@', '').trim();
      const on = $('#on').value.trim();

      if (!un && !on) {
        alertMsg('Укажи ник или имя клиента');
        return;
      }

      const { data, error } = await db.from('clients')
        .insert({ username: un || null, own_name: on || null })
        .select()
        .single();

      if (error) throw error;
      cid = data.id;
    }

    const { data: order, error: orderError } = await db
      .from('orders')
      .insert({ client_id: cid })
      .select()
      .single();

    if (orderError) throw orderError;

    const { error: itemsError } = await db.from('items').insert(
      draft.map(x => ({ ...x, order_id: order.id }))
    );

    if (itemsError) throw itemsError;

    draft = [];
    lastPhoto = null;
    tab = 'orders';
    orderTab = 'todo';

    await loadData();
    alertMsg('Заказ сохранён');
  } catch (e) {
    alertMsg('Ошибка: ' + e.message);
  }
}

/* ---------- РЕДАКТИРОВАНИЕ ---------- */
async function editItem(id) {
  let it = null;

  orders.forEach(o => (o.items || []).forEach(i => {
    if (i.id === id) it = i;
  }));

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

  const { error } = await db.from('items').update({
    size,
    color,
    qty: +qty,
    cost_cny: +cost,
    price_uzs: +price
  }).eq('id', id);

  if (error) return alertMsg(error.message);
  await loadData();
}

/* ---------- ПУБЛИКАЦИЯ КАРТОЧКИ ---------- */
function publishHtml() {
  return `
    <div class="card">
      <label>Главное фото товара</label>
      <input id="pubPhoto" type="file" accept="image/*">

      <label>Категория</label>
      <input id="pubCategory" placeholder="Например: футболка">

      <label>Цена в сумах</label>
      <input id="pubPrice" type="number" placeholder="55000">

      <label>Размеры</label>
      <input id="pubSizes" placeholder="S M L XL">

      <label>Ссылка на товар</label>
      <input id="pubLink" type="url" placeholder="https://...">

      <button class="main" id="publishBtn">Опубликовать карточку</button>
    </div>

    <div class="card">
      <label>Расцветки опубликованного товара</label>
      <div class="m" style="margin:8px 0">
        После публикации выбери дополнительные фотографии.
        Они появятся ответами в комментариях под нужным постом.
      </div>

      <label>Артикул последней публикации</label>
      <div class="big" id="publishedArticle">
        ${lastPublishedArticle ? 'N°' + String(lastPublishedArticle).padStart(5, '0') : '—'}
      </div>

      <input id="colorPhotos" type="file" accept="image/*" multiple>
      <button class="main" id="sendColorsBtn">Отправить расцветки в комментарии</button>
      <div class="conv" id="colorStatus">
        Выбери фотографии после публикации карточки.
      </div>
    </div>
  `;
}

function bindPublish() {
  $('#publishBtn').onclick = publishCard;
  $('#sendColorsBtn').onclick = sendColors;
}

async function callPublishFunction(payload) {
  const { data, error } = await db.functions.invoke('publish-card', {
    body: {
      ...payload,
      initData: tg.initData
    }
  });

  if (error) {
    let message = error.message || 'Ошибка функции';
    try {
      const response = await error.context.json();
      message = response.error || message;
    } catch (_) {}
    throw new Error(message);
  }

  if (data?.error) throw new Error(data.error);
  return data;
}

async function publishCard() {
  const button = $('#publishBtn');
  const file = $('#pubPhoto').files[0];

  const category = $('#pubCategory').value.trim();
  const price = $('#pubPrice').value.trim();
  const sizes = $('#pubSizes').value.trim();
  const link = $('#pubLink').value.trim();

  if (!file || !category || !price || !sizes || !link) {
    alertMsg('Заполни все поля и выбери главное фото');
    return;
  }

  button.disabled = true;
  button.textContent = 'Публикуем...';

  try {
    const photoUrl = await uploadFile(file);

    const result = await callPublishFunction({
      action: 'publish',
      category,
      price,
      sizes,
      link,
      photoUrl
    });

    lastPublishedArticle = Number(result.article);
    lastColorUrls = [];

    $('#publishedArticle').textContent =
      'N°' + String(lastPublishedArticle).padStart(5, '0');

    $('#colorStatus').textContent =
      'Карточка опубликована. Теперь можно добавить фотографии расцветок.';

    $('#pubPhoto').value = '';
    $('#pubCategory').value = '';
    $('#pubPrice').value = '';
    $('#pubSizes').value = '';
    $('#pubLink').value = '';

    alertMsg('Карточка N°' +
      String(lastPublishedArticle).padStart(5, '0') +
      ' опубликована!');
  } catch (e) {
    alertMsg('Ошибка публикации: ' + e.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Опубликовать карточку';
  }
}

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

  try {
    const urls = [];

    for (const file of files) {
      urls.push(await uploadFile(file));
    }

    status.textContent = 'Отправляю фотографии в комментарии...';

    await callPublishFunction({
      action: 'colors',
      article: lastPublishedArticle,
      photos: urls
    });

    lastColorUrls = urls;
    $('#colorPhotos').value = '';
    status.textContent = 'Расцветки успешно добавлены в комментарии!';
    alertMsg('Фотографии расцветок отправлены!');
  } catch (e) {
    status.textContent = e.message;
    alertMsg('Не удалось отправить расцветки: ' + e.message);
  } finally {
    button.disabled = false;
  }
}

/* ---------- ПЕРЕКЛЮЧЕНИЕ ВКЛАДОК ---------- */
document.querySelectorAll('.tab').forEach(b => {
  b.onclick = () => {
    tab = b.dataset.t;
    render();
  };
});

loadRate().then(loadData);
