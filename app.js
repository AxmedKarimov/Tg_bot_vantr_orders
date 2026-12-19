/* VΛNTR Orders · app.js · версия 3.5 */

/* ---------- ИНИЦИАЛИЗАЦИЯ ---------- */
const APP_VERSION = '3.5';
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

// ссылка на iPost вида https://t.me/... или https://... (впиши сюда одну строку)
const IPOST_URL = '';

// размеры и категории
const NO_SIZE = 'без размера';
const NO_SIZE_TEXT = 'без размера 🚫';   // так это выглядит в посте
const SMALL_FIT_TEXT = 'маломерка 👶';   // добавляется в пост, только если включена маломерка
const rangeArr = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i));
const SIZE_SETS = { clothes: SIZES, shoes: rangeArr(35, 46), ring: rangeArr(15, 22), none: [] };
const SIZE_TYPE_NAMES = { clothes: 'Одежда: S – 4XL', shoes: 'Обувь: 35 – 46', ring: 'Кольца: 15 – 22', none: 'Без размеров' };
const CATEGORIES = [
  { g: '👕 Одежда', t: 'clothes', items: ['футболка', 'майка', 'топ', 'рубашка', 'худи', 'свитшот', 'кофта', 'свитер', 'куртка', 'кожанка', 'ветровка', 'пуховик', 'пальто', 'жилет', 'джинсы', 'брюки', 'штаны', 'спортивка', 'шорты', 'юбка', 'платье', 'комбинезон', 'костюм', 'купальник', 'пижама', 'пеньюар', 'бельё', 'носки', 'колготки'] },
  { g: '🧢 Головные уборы и шарфы', t: 'clothes', items: ['шапка', 'кепка', 'панама', 'шарф', 'перчатки'] },
  { g: '👟 Обувь', t: 'shoes', items: ['кроссовки', 'кеды', 'ботинки', 'сапоги', 'туфли', 'тапочки', 'сланцы'] },
  { g: '💍 Кольца', t: 'ring', items: ['кольцо'] },
  { g: '✨ Украшения', t: 'none', items: ['серьги', 'цепочка', 'браслет', 'подвеска', 'часы'] },
  { g: '👜 Аксессуары', t: 'none', items: ['сумка', 'рюкзак', 'кошелёк', 'ремень', 'очки', 'брелок', 'чехол', 'косметичка'] }
];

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
let cargoFilter = 'all';        // фильтр карго (во вкладке «Приехало»)
let archiveView = false;        // открыт ли экран архива
let extraSizes = [];            // свои размеры текущей карточки
let smallFit = false;           // включена ли «маломерка»
let payPct = 0;                 // процент оплаты у позиции в форме заказа
let calcMarkup = localStorage.getItem('calc_mode') === '1';       // режим калькулятора с поправкой
let markupAmt = +localStorage.getItem('calc_markup') || 25000;    // сумма поправки, сум
if (calcMarkup) document.body.classList.add('calc-private');
const PAY_PRESETS = [0, 30, 50, 70, 80, 85, 100];
const panes = {};           // готовые вкладки: поля остаются заполненными при переключении

/* защита от повторных нажатий и заказ по артикулу */
let saving = false;         // идёт сохранение заказа
let pushBusy = false;       // идёт добавление в список
let pubBusy = false;        // идёт публикация
let artLooking = false;     // идёт поиск артикула
let orderReqId = null;      // ключ заказа: повтор того же запроса сервер не дублирует
let artPhoto = null;        // фото товара из каталога
let artSizes = [];          // размеры товара из каталога

/* прибыль: курс на момент заказа и добавка сверху хранятся на телефоне */
const lsJson = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || '') || d; } catch (_) { return d; } };
let itemRates = lsJson('item_rates', {});
let itemExtra = lsJson('item_extra', {});
const saveMap = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

const me = tg.initDataUnsafe && tg.initDataUnsafe.user;
if (!me || !ADMIN_IDS.includes(me.id)) {
  document.body.innerHTML = '<div class="empty">Нет доступа</div>';
  throw new Error('denied');
}

/* ---------- СТИЛИ версии 3.2 (подгружаются вместе с app.js) ---------- */
const V_CSS = `
.grp{padding:0;overflow:hidden;border-left:4px solid var(--line)}
.grp.has-debt{border-left-color:var(--bad)}
.grp.all-paid{border-left-color:var(--ok)}
.grp-head{display:flex;align-items:center;gap:12px;padding:16px 18px;cursor:pointer}
.grp-name{font-size:16px;font-weight:800}
.grp-body{padding:14px 18px 16px;border-top:1px solid var(--line)}
.chev{color:var(--mute);font-size:18px;transition:transform .2s}
.chev.open{transform:rotate(180deg)}
.bad-t{color:var(--bad);font-weight:700}
.ok-t{color:var(--ok);font-weight:700}
.bad-b{background:rgba(255,133,133,.14);color:var(--bad);margin-left:6px}
.irow{display:flex;gap:12px;padding:12px 0;border-top:1px solid var(--line)}
.irow:first-of-type{border-top:0}
.irow img,.noimg,.thumb{width:48px;height:48px;max-width:48px;border-radius:12px;object-fit:cover;flex-shrink:0;background:var(--s2)}
.noimg{display:flex;align-items:center;justify-content:center;font-size:20px}
.item-actions{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.edit-box{margin:10px 0;padding:14px;border-radius:16px;background:var(--input);border:1px solid var(--vio)}
.edit-box input,.edit-box select{background:var(--card1)}
.dup-hint{margin:-2px 0 12px;padding:10px 12px;border-radius:12px;background:rgba(255,133,133,.12);color:var(--bad);font-size:13px;line-height:1.5}
.dup-hint .ghost{margin-left:6px}
.arch-row{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--line);font-size:14px}
.arch-row:first-child{border-top:0}
.btn-go{padding:9px 14px;border:0;border-radius:12px;background:var(--accent);color:var(--accent-t);font-size:13px;font-weight:800;cursor:pointer}
.tabrow{display:flex;gap:8px;align-items:stretch;margin:4px 0 14px}
.tabrow .subtabs{margin:0}
.filter-btn{position:relative;width:52px;border-radius:15px;border:1px solid var(--line);background:var(--s1);color:var(--text);font-size:20px;cursor:pointer;flex-shrink:0}
.filter-btn.on{border-color:var(--vio);background:var(--vio-bg)}
.filter-btn i{position:absolute;top:8px;right:9px;width:8px;height:8px;border-radius:50%;background:var(--vio)}
.sw{position:relative;width:46px;height:26px;border-radius:13px;border:0;background:var(--line);cursor:pointer;flex-shrink:0;padding:0;transition:background .2s}
.sw span{position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:transform .2s;box-shadow:0 1px 3px rgba(0,0,0,.3)}
.sw.on{background:var(--ok)}
.sw.on span{transform:translateX(20px)}
.swrow{display:flex;align-items:center;gap:10px;margin-top:8px}
.swrow.big{margin:4px 0 14px}
.sw-t{font-size:13px;font-weight:700}
.picker{width:100%;text-align:left;padding:13px;margin:5px 0 10px;border-radius:14px;border:1px solid var(--line);background:var(--input);color:var(--text);font-size:15px;font-family:inherit;cursor:pointer;display:flex;justify-content:space-between;align-items:center}
.picker::after{content:'▾';color:var(--mute)}
.picker.empty-v{color:var(--mute)}
.sheet{position:fixed;inset:0;z-index:50}
.sheet-bg{position:absolute;inset:0;background:rgba(0,0,0,.55)}
.sheet-panel{position:absolute;left:0;right:0;bottom:0;max-height:70vh;display:flex;flex-direction:column;background:var(--card1);border-radius:24px 24px 0 0;border:1px solid var(--line);border-bottom:0;padding:8px 16px calc(16px + env(safe-area-inset-bottom));animation:sheetUp .22s ease-out;box-shadow:0 -12px 40px rgba(0,0,0,.4)}
@keyframes sheetUp{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}
.sheet-grab{width:40px;height:4px;border-radius:2px;background:var(--line);margin:4px auto 10px}
.sheet-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}
.sheet-title{font-size:16px;font-weight:800}
.sheet-search{margin:0 0 10px}
.sheet-list{overflow-y:auto;-webkit-overflow-scrolling:touch;flex:1;min-height:0}
.sheet-sec{font-size:12px;font-weight:800;color:var(--vio);margin:14px 4px 6px}
.sheet-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;text-align:left;padding:13px 12px;margin:0;border:0;border-bottom:1px solid var(--line);background:transparent;color:var(--text);font-size:15px;font-family:inherit;cursor:pointer}
.sheet-item.on{color:var(--ink);font-weight:800}
.sheet-item small{color:var(--mute);margin-left:auto;font-size:12px}
.sheet-new{color:var(--vio);font-weight:800}
.sheet-del{padding:4px 10px;color:var(--bad)}
.toast{position:fixed;left:16px;right:16px;bottom:calc(92px + env(safe-area-inset-bottom));z-index:60;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 16px;border-radius:16px;background:var(--text);color:var(--bg);font-size:14px;font-weight:700;box-shadow:0 10px 30px rgba(0,0,0,.4);transform:translateY(20px);opacity:0;pointer-events:none;transition:.25s}
.toast.show{transform:none;opacity:1;pointer-events:auto}
.toast button{border:0;background:transparent;color:var(--vio);font-weight:900;font-size:14px;cursor:pointer}
`;
document.head.insertAdjacentHTML('beforeend', '<style id="v-css">' + V_CSS + '</style>');

/* ---------- ДИЗАЙН 3.3: анимации, акцент по разделам, окна, дневная тема ---------- */
const V33_CSS = `
@property --stage{syntax:'<color>';inherits:true;initial-value:#8f9cff}
:root{--stage:#8f9cff;--on-stage:#14160a;--ease:cubic-bezier(.2,.8,.2,1);transition:--stage .6s ease}

[data-theme="light"]{
  --bg:#eceff5;--top1:#ffffff;--s1:#ffffff;--s2:#e8ebf2;--card1:#ffffff;--line:#e0e4ed;
  --text:#14161c;--mute:#697080;--input:#f3f5fa;--bar:rgba(255,255,255,.9);
  --shadow:rgba(45,55,100,.11);--glow:rgba(130,170,20,.32);
}

body{background:var(--bg);background:radial-gradient(900px 380px at 50% -140px,color-mix(in srgb,var(--stage) 16%,transparent),transparent) no-repeat,var(--bg);font-variant-numeric:tabular-nums}
.top{background:linear-gradient(180deg,var(--top1) 0%,var(--bg) 100%)}
.top::after{content:'';position:absolute;left:16px;right:16px;bottom:2px;height:2px;border-radius:2px;background:linear-gradient(90deg,transparent,var(--stage),transparent);opacity:.95}

button{transition:transform .16s var(--ease),background .2s,border-color .2s,box-shadow .2s,color .2s,opacity .2s}
button:active{transform:scale(.96)}
.card{border-radius:22px;box-shadow:inset 0 1px 0 rgba(255,255,255,.04),0 10px 28px var(--shadow)}
.ghost{border-radius:999px;padding:9px 15px;background:transparent}
.ghost:active{background:var(--s2)}
.btn-go{border-radius:999px;padding:10px 18px;box-shadow:0 4px 14px var(--glow)}
.btn-go.danger{background:var(--bad);color:#fff;box-shadow:none}
button.main{border-radius:18px;padding:16px}
input,select,textarea{border-radius:16px;padding:14px 15px;transition:border-color .2s,box-shadow .2s}
input:focus,select:focus,textarea:focus{border-color:var(--stage);box-shadow:0 0 0 4px var(--vio-bg);box-shadow:0 0 0 4px color-mix(in srgb,var(--stage) 20%,transparent)}
.picker{border-radius:16px;padding:14px 15px;transition:border-color .2s,transform .16s var(--ease)}
.picker:active{transform:scale(.99);border-color:var(--stage)}
.size-chip{transition:all .2s var(--ease)}
.size-chip.on{transform:translateY(-1px)}

/* нижняя панель: плавающая «таблетка» едет к выбранной вкладке */
.tabs{border-radius:26px;padding:7px;position:fixed}
.tab{position:relative;z-index:1;transition:color .25s}
.tab.on{background:transparent;box-shadow:none;color:var(--accent-t)}
.tabs .ind{top:7px;bottom:7px;border-radius:19px;background:var(--accent);box-shadow:0 6px 18px var(--glow)}
.ind{position:absolute;left:0;opacity:0;pointer-events:none;transition:transform .42s var(--ease),width .42s var(--ease),opacity .2s}

/* вкладки внутри раздела: цвет меняется вместе с этапом */
.subtabs{position:relative;border-radius:18px;padding:5px}
.subtab{position:relative;z-index:1;background:transparent;transition:color .25s}
.subtab.on{background:transparent;color:var(--on-stage)}
.subtab.on small,.subtab.on small span{color:inherit}
.subtabs .ind{top:5px;bottom:5px;border-radius:13px;background:var(--stage);box-shadow:0 6px 16px var(--glow);box-shadow:0 6px 16px color-mix(in srgb,var(--stage) 35%,transparent)}

/* фильтр: аккуратная кнопка вместо шестерёнки */
.filter-btn{display:flex;align-items:center;justify-content:center;width:54px;border-radius:18px;color:var(--mute);position:relative}
.filter-btn.on{color:var(--stage);border-color:var(--stage);background:var(--vio-bg);background:color-mix(in srgb,var(--stage) 14%,transparent)}
.filter-btn b{position:absolute;top:-6px;right:-6px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:var(--stage);color:var(--on-stage);font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center}

/* клиенты: плавное раскрытие */
.grp{border-radius:22px}
.grp-head{transition:background .2s}
.grp-head:active{background:var(--s2)}
.grp-collapse{display:grid;grid-template-rows:0fr;transition:grid-template-rows .36s var(--ease)}
.grp.open .grp-collapse{grid-template-rows:1fr}
.grp-inner{overflow:hidden;min-height:0}
.grp-inner .grp-body{border-top:1px solid var(--line)}

/* появление экранов и карточек */
#view.swap{animation:viewIn .34s var(--ease)}
#view.swap .grp,#view.swap>div>.card{animation:cardIn .42s var(--ease) both;animation-delay:calc(var(--i,0)*45ms)}
@keyframes viewIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes cardIn{from{opacity:0;transform:translateY(14px) scale(.985)}to{opacity:1;transform:none}}

/* нижние шторки и окна */
.sheet-bg{-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);animation:fadeIn .22s}
.sheet-panel{border-radius:28px 28px 0 0;animation:sheetUp .3s var(--ease)}
.sheet.closing .sheet-bg{animation:fadeOut .2s forwards}
.sheet.closing .sheet-panel{animation:sheetDown .22s ease-in forwards}
.sheet-item{transition:background .15s,padding .2s var(--ease);border-radius:12px;border-bottom:1px solid transparent}
.sheet-item:active{background:var(--s2)}
.sheet-item.on::after{content:'✓';color:var(--stage);font-weight:900;margin-left:8px}
.sheet-sec{color:var(--stage)}
@keyframes fadeIn{from{opacity:0}to{opacity:1}}
@keyframes fadeOut{to{opacity:0}}
@keyframes sheetDown{to{transform:translateY(60px);opacity:0}}

.dlg{position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;padding:24px}
.dlg-bg{position:absolute;inset:0;background:rgba(0,0,0,.55);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);animation:fadeIn .2s}
.dlg-card{position:relative;width:100%;max-width:340px;background:var(--card1);border:1px solid var(--line);border-radius:28px;padding:26px 20px 18px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.45);animation:popIn .3s var(--ease)}
.dlg-ic{font-size:36px;margin-bottom:10px}
.dlg-title{font-size:17px;font-weight:800;margin-bottom:6px}
.dlg-text{font-size:15px;line-height:1.5;margin-bottom:20px;color:var(--text)}
.dlg-btns{display:flex;gap:10px}
.dlg-btns button{flex:1;height:48px;padding:0}
.dlg.closing .dlg-bg{animation:fadeOut .18s forwards}
.dlg.closing .dlg-card{animation:popOut .18s forwards}
@keyframes popIn{from{opacity:0;transform:scale(.9) translateY(10px)}to{opacity:1;transform:none}}
@keyframes popOut{to{opacity:0;transform:scale(.94)}}

.toast{border-radius:18px;gap:10px;justify-content:flex-start}
.toast span{flex:1}
.toast button{flex-shrink:0}
.toast.err{background:var(--bad);color:#fff}
.toast.err button{color:#fff}
.toast.ok .t-ic{color:var(--ok)}

/* переключатель */
.sw{width:48px;height:28px;border-radius:14px}
.sw span{width:22px;height:22px;transition:transform .3s cubic-bezier(.34,1.56,.64,1)}
.sw.on span{transform:translateX(20px)}

@media (prefers-reduced-motion:reduce){*{animation-duration:.01ms!important;transition-duration:.01ms!important}}
`;
document.head.insertAdjacentHTML('beforeend', '<style id="v-css2">' + V33_CSS + '</style>');
document.head.insertAdjacentHTML('beforeend', '<style id="v-css3">' + `
.warn-t{color:#ffb547;font-weight:700}
[data-theme="light"] .warn-t{color:#b86e00}
.grp.has-part{border-left-color:#ffb547}
.pay-mini{padding:4px 10px;margin-left:auto;font-size:14px}
.pay-sum{padding:12px 14px;border-radius:14px;background:var(--input);line-height:1.6;font-size:14px}
.size-chip small{display:block;font-size:10px;opacity:.7;margin-top:1px;font-weight:600}
.calc-title{display:flex;align-items:center;gap:6px;padding:6px 0 8px;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:manipulation}
body.calc-private .rate{display:none}
` + '</style>');

/* ---------- ДИЗАЙН 3.5: мягкие кнопки, прибыль, калькулятор ---------- */
document.head.insertAdjacentHTML('beforeend', '<style id="v-css4">' + `
button.ghost,button.soft{padding:9px 15px;border-radius:999px;border:1px solid var(--line);border:1px solid color-mix(in srgb,var(--stage) 30%,transparent);background:var(--s2);background:color-mix(in srgb,var(--stage) 10%,transparent);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);color:var(--text);font-size:13px;font-weight:700;cursor:pointer}
button.ghost:active,button.soft:active{background:color-mix(in srgb,var(--stage) 22%,transparent)}
button.soft.danger-s{color:var(--bad);border-color:color-mix(in srgb,var(--bad) 40%,transparent);background:color-mix(in srgb,var(--bad) 10%,transparent)}
button:disabled{opacity:.55}
.pf{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;margin:8px 0 2px;padding:9px 12px;border-radius:14px;background:var(--input)}
.pf .m{margin:0;flex-basis:100%;order:3}
.pos-t{color:var(--ok);font-weight:800;font-size:15px}
.neg-t{color:var(--bad);font-weight:800;font-size:15px}
.pf .plus{margin-left:auto;padding:4px 14px;font-size:17px;font-weight:900;line-height:1.2}
.calc-card{border:1px solid var(--line);border:1px solid color-mix(in srgb,var(--ok) 45%,var(--line));transition:border-color .3s,box-shadow .3s}
.calc-card.mk{border-color:var(--cny);box-shadow:0 0 0 2px rgba(255,92,99,.35),0 0 18px rgba(255,92,99,.25)}
.yuan-btn{width:26px;height:26px;border-radius:50%;border:1px solid var(--line);background:transparent;color:var(--cny);font-size:13px;font-weight:900;padding:0;opacity:.85;cursor:pointer}
.mk-plus{margin-left:auto;padding:3px 12px !important;font-size:15px !important;line-height:1.2}
.cl-top{display:flex;align-items:center;justify-content:space-between;gap:10px}
` + '</style>');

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

function alertMsg(m) {
  const text = String(m || '');
  const isErr = /ошибк|не удалось|не получилось|не вышло|не найден|нет доступа|не загруз|выбери|впиши|укажи|добавь|заполни|введи|проверь|не раньше|уже есть|нельзя/i.test(text);
  if (text.length > 110) { dialog({ icon: isErr ? '⚠️' : '✅', text, ok: 'Понятно' }); return; }
  toast(text, null, isErr ? 'err' : 'ok');
}

function askConfirm(text) {
  const danger = /удалить|отменить публикацию|исчезнет|очистить/i.test(text);
  return dialog({ icon: danger ? '🗑' : '❓', text, ok: 'Да', cancel: 'Нет', danger });
}

function dialog({ icon = '❓', title = '', text, ok = 'Ок', cancel = '', danger = false }) {
  return new Promise(resolve => {
    document.querySelectorAll('.dlg').forEach(e => e.remove());
    const el = document.createElement('div');
    el.className = 'dlg';
    el.innerHTML = `<div class="dlg-bg"></div><div class="dlg-card">
      <div class="dlg-ic">${icon}</div>
      ${title ? `<div class="dlg-title">${esc(title)}</div>` : ''}
      <div class="dlg-text">${esc(text).replace(/\\n/g, '<br>')}</div>
      <div class="dlg-btns">${cancel ? `<button type="button" class="ghost" data-r="0">${esc(cancel)}</button>` : ''}<button type="button" class="btn-go ${danger ? 'danger' : ''}" data-r="1">${esc(ok)}</button></div>
    </div>`;
    document.body.appendChild(el);
    const done = r => { el.classList.add('closing'); setTimeout(() => el.remove(), 190); resolve(r); };
    el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => done(b.dataset.r === '1'));
    el.querySelector('.dlg-bg').onclick = () => done(false);
  });
}

// ни один шаг не может повиснуть молча
function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(label + ': нет ответа за ' + Math.round(ms / 1000) + ' с')), ms);
    promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

// кнопка блокируется на время действия: повторное нажатие ничего не делает
async function guard(btn, fn) {
  if (btn && btn.disabled) return;
  if (btn) btn.disabled = true;
  try { return await fn(); } finally { if (btn) btn.disabled = false; }
}

/* ---------- НИЖНЯЯ ШТОРКА (вместо экрана выбора на весь экран) ---------- */
function closeSheet() {
  const el = $('#sheet');
  if (!el) return;
  el.classList.add('closing');
  setTimeout(() => { if (el.parentNode) el.remove(); }, 210);
}

// sections: [{ title, items: [{ value, label, sub, on, del }] }]
function openSheet({ title, sections, search, onPick, onCustom, onDel }) {
  document.querySelectorAll('.sheet').forEach(e => e.remove());
  const wrap = document.createElement('div');
  wrap.id = 'sheet';
  wrap.className = 'sheet';
  wrap.innerHTML = `
    <div class="sheet-bg" onclick="closeSheet()"></div>
    <div class="sheet-panel">
      <div class="sheet-grab"></div>
      <div class="sheet-head"><div class="sheet-title">${esc(title)}</div><button type="button" class="ghost" onclick="closeSheet()">✕</button></div>
      ${search ? `<input id="sheetSearch" class="sheet-search" placeholder="${esc(search)}" autocomplete="off">` : ''}
      <div class="sheet-list" id="sheetList"></div>
    </div>`;
  document.body.appendChild(wrap);

  const draw = () => {
    const raw = ((wrap.querySelector('#sheetSearch') || {}).value || '').trim();
    const q = norm(raw);
    let html = '';
    sections.forEach(sec => {
      const its = sec.items.filter(it => !q || norm(it.label).includes(q));
      if (!its.length) return;
      if (sec.title) html += `<div class="sheet-sec">${esc(sec.title)}</div>`;
      its.forEach(it => {
        html += `<button type="button" class="sheet-item ${it.on ? 'on' : ''}" data-v="${esc(it.value)}">${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}${it.del ? '<span class="sheet-del" data-del="1">✕</span>' : ''}</button>`;
      });
    });
    const exact = sections.some(sec => sec.items.some(it => norm(it.label) === q));
    if (onCustom && raw && !exact) html += `<button type="button" class="sheet-item sheet-new" data-custom="1">➕ Использовать «${esc(raw)}»</button>`;
    if (!html) html = '<div class="m" style="padding:14px">Ничего не найдено</div>';

    const list = wrap.querySelector('#sheetList');
    list.innerHTML = html;
    list.querySelectorAll('[data-v]').forEach(b => b.onclick = e => {
      if (e.target.dataset.del) {
        e.stopPropagation();
        if (onDel) onDel(b.dataset.v);
        sections.forEach(sec => { sec.items = sec.items.filter(it => it.value !== b.dataset.v); });
        draw();
        return;
      }
      closeSheet();
      onPick(b.dataset.v);
    });
    const c = list.querySelector('[data-custom]');
    if (c) c.onclick = () => { closeSheet(); onCustom(raw); };
  };

  draw();
  const si = wrap.querySelector('#sheetSearch');
  if (si) si.addEventListener('input', draw);
}

let toastTimer = null;
function toast(text, undoFn, kind) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
  el.className = 'toast ' + (kind || 'ok') + ' show';
  const ic = kind === 'err' ? '⚠️' : '✓';
  el.innerHTML = `<b class="t-ic">${ic}</b><span>${esc(text)}</span>${undoFn ? '<button type="button" id="toastUndo">Отменить</button>' : ''}`;
  if (undoFn) $('#toastUndo').onclick = () => { el.classList.remove('show'); undoFn(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), undoFn ? 6000 : kind === 'err' ? 5000 : 3500);
}

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (_) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (_) { return false; }
}

const switchHtml = (on, handler) =>
  `<button type="button" class="sw ${on ? 'on' : ''}" role="switch" aria-checked="${on ? 'true' : 'false'}" onclick="${handler}"><span></span></button>`;

/* ---------- КАТЕГОРИИ И РАЗМЕРЫ ---------- */
function getCustomCats() { try { return JSON.parse(localStorage.getItem('custom_cats') || '[]'); } catch (_) { return []; } }
function saveCustomCats(list) { try { localStorage.setItem('custom_cats', JSON.stringify(list)); } catch (_) {} }
const catKey = x => String(x || '').trim().toLowerCase().replace(/_/g, ' ');

function catType(name) {
  const n = catKey(name);
  for (const g of CATEGORIES) if (g.items.includes(n)) return g.t;
  const c = getCustomCats().find(x => catKey(x.name) === n);
  return c ? c.t : 'none';
}

function categorySections(current) {
  const secs = CATEGORIES.map(g => ({
    title: g.g,
    items: g.items.map(n => ({ value: n, label: n, on: catKey(current) === n }))
  }));
  const mine = getCustomCats();
  if (mine.length) secs.push({ title: '⭐ Мои категории', items: mine.map(c => ({ value: c.name, label: c.name, sub: SIZE_TYPE_NAMES[c.t], del: true, on: catKey(current) === catKey(c.name) })) });
  return secs;
}

// выбор категории: список, поиск, своя категория (запоминается)
function openCategorySheet(current, onChosen) {
  openSheet({
    title: 'Категория',
    search: 'Найти или написать свою',
    sections: categorySections(current),
    onPick: v => onChosen(v),
    onDel: v => saveCustomCats(getCustomCats().filter(c => c.name !== v)),
    onCustom: text => {
      openSheet({
        title: `Размеры для «${text}»`,
        sections: [{ items: Object.keys(SIZE_TYPE_NAMES).map(k => ({ value: k, label: SIZE_TYPE_NAMES[k] })) }],
        onPick: t => {
          const list = getCustomCats().filter(c => catKey(c.name) !== catKey(text));
          list.push({ name: text, t });
          saveCustomCats(list);
          onChosen(text);
        }
      });
    }
  });
}

function sizeBase(catName) { return SIZE_SETS[catType(catName)] || []; }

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
// акцент меняется вместе с разделом и плавно перетекает (см. --stage в стилях)
const ACCENTS = {
  dark: { todo: '#ffb547', ordered: '#8f9cff', arrived: '#4fe3c1', add: '#62c9ff', publish: '#d8f26b', stat: '#ffd166', archive: '#c49bff' },
  light: { todo: '#d98a00', ordered: '#4f5fe8', arrived: '#0f9e83', add: '#1b8fd0', publish: '#6f8f00', stat: '#b8860b', archive: '#8a4fe0' }
};

function setAccent() {
  const key = tab === 'orders' ? orderTab : tab === 'stat' && archiveView ? 'archive' : tab;
  const map = ACCENTS[theme] || ACCENTS.dark;
  const r = document.documentElement.style;
  r.setProperty('--stage', map[key] || map.publish);
  r.setProperty('--on-stage', theme === 'light' && (key === 'ordered' || key === 'archive' || key === 'add' || key === 'arrived') ? '#ffffff' : '#14160a');
}

// «таблетка» под выбранной вкладкой плавно переезжает на новую
const indPos = {};
function slideInd(container, key, activeSel) {
  if (!container) return;
  let ind = container.querySelector(':scope > .ind');
  if (!ind) { ind = document.createElement('span'); ind.className = 'ind'; container.prepend(ind); }
  const act = container.querySelector(activeSel);
  if (!act) { ind.style.opacity = '0'; return; }
  const left = act.offsetLeft, width = act.offsetWidth;
  const prev = indPos[key];
  if (prev) {
    ind.style.transition = 'none';
    ind.style.width = prev.width + 'px';
    ind.style.transform = `translateX(${prev.left}px)`;
    void ind.offsetWidth;
  }
  ind.style.transition = '';
  ind.style.opacity = '1';
  ind.style.width = width + 'px';
  ind.style.transform = `translateX(${left}px)`;
  indPos[key] = { left, width };
}

let lastViewKey = '';
function animateView() {
  const key = [tab, orderTab, archiveView, pubTab].join(':');
  if (key === lastViewKey) return;
  lastViewKey = key;
  const v = $('#view');
  v.classList.remove('swap');
  void v.offsetWidth;
  v.classList.add('swap');
  setTimeout(() => v.classList.remove('swap'), 900);
}

function applyTheme() {
  document.documentElement.dataset.theme = theme;
  const bg = theme === 'light' ? '#f2f3f6' : '#121214';
  try { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); } catch (_) {}
  const b = $('#themeBtn');
  if (b) b.textContent = theme === 'light' ? '🌙' : '☀️';
  setAccent();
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
  ensureRates();
  if (tab === 'stat' || tab === 'orders') render();
}

// курс «заказа»: запоминаем курс в момент, когда позиция впервые появилась в приложении
function ensureRates() {
  if (!(rate > 0)) return;
  let ch = false;
  orders.forEach(o => (o.items || []).forEach(i => { if (!itemRates[i.id]) { itemRates[i.id] = rate; ch = true; } }));
  if (ch) saveMap('item_rates', itemRates);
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
    ensureRates();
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
    ensureRates();
  } catch (e) { alertMsg('Не удалось загрузить заказы: ' + e.message); }
  render();
}

function clientName(id) {
  const c = clients.find(x => x.id === id);
  return c ? (c.own_name || (c.username ? '@' + c.username : 'Клиент ' + c.id)) : 'Клиент';
}

function refreshClientOptions() {
  const cur = $('#cl') ? $('#cl').value : '';
  if ($('#clBtn')) setClient(cur ? +cur : null);
}

// выбранный клиент в форме заказа
function setClient(id) {
  if (!$('#cl')) return;
  $('#cl').value = id ? String(id) : '';
  const btn = $('#clBtn');
  btn.textContent = id ? clientName(+id) : '➕ Новый клиент';
  btn.classList.toggle('empty-v', !id);
  $('#newc').classList.toggle('hide', !!id);
}

function openClientSheet() {
  const cur = $('#cl').value;
  openSheet({
    title: 'Клиент',
    search: 'Найти клиента',
    sections: [
      { items: [{ value: '', label: '➕ Новый клиент', on: !cur }] },
      { title: 'Клиенты', items: clients.map(c => ({ value: String(c.id), label: clientName(c.id), on: String(c.id) === cur })) }
    ],
    onPick: v => setClient(v ? +v : null)
  });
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

function renderCore() {
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  const view = $('#view');
  const title = $('#title');

  if (tab === 'orders') {
    title.textContent = 'Заказы';
    const shown = STAGES.filter(x => x.k !== 'delivered'); // «Выдано» живёт в профиле, в архиве
    const stat = {};
    STAGES.forEach(x => stat[x.k] = { n: 0, paid: 0 });
    orders.forEach(o => (o.items || []).forEach(i => { const st = stat[stageOf(i)]; st.n++; if (isPaid(i)) st.paid++; }));
    if (!shown.some(x => x.k === orderTab)) orderTab = 'todo';
    const activeFilters = (payFilter !== 'all' ? 1 : 0) + (cargoFilter !== 'all' ? 1 : 0);

    view.innerHTML = `
      <div class="tabrow">
        <div class="subtabs" style="flex:1">
          ${shown.map(x => `<button class="subtab ${orderTab === x.k ? 'on' : ''}" data-order-tab="${x.k}">${x.t}<small>${stat[x.k].n} · <span class="ok-t">✓${stat[x.k].paid}</span> <span class="bad-t">✗${stat[x.k].n - stat[x.k].paid}</span></small></button>`).join('')}
        </div>
        <button type="button" class="filter-btn ${activeFilters ? 'on' : ''}" id="filterBtn" aria-label="Фильтр"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h9M19 7h1M4 17h3M13 17h7"/><circle cx="16" cy="7" r="2.3"/><circle cx="10" cy="17" r="2.3"/></svg>${activeFilters ? `<b>${activeFilters}</b>` : ''}</button>
      </div>
      ${listHtml(orderTab)}
    `;
    view.querySelectorAll('[data-order-tab]').forEach(b => b.onclick = () => { orderTab = b.dataset.orderTab; render(); });
    $('#filterBtn').onclick = openFilterSheet;
    bindMoney($('#ei-price'));
    bindMoney($('#ei-paid'));
  }

  if (tab === 'add') {
    title.textContent = 'Добавить заказ';
    mountPane('add', formHtml, bindForm);
    refreshClientOptions();
    if (preClient) {
      setClient(preClient);
      preClient = null;
    }
  }

  if (tab === 'publish') {
    title.textContent = editArticle ? 'Редактирование поста' : 'Публикация';
    mountPane('publish', publishHtml, bindPublish);
    paintSchedList();
  }

  if (tab === 'stat') {
    title.textContent = archiveView ? 'Архив' : 'Профиль';
    view.innerHTML = archiveView ? archiveScreenHtml() : statHtml();
    if (archiveView) bindArchive(); else bindStatCalc();
  }
}

function render() {
  renderCore();
  setAccent();
  animateView();
  requestAnimationFrame(() => {
    slideInd($('.tabs'), 'main', '.tab.on');
    const sub = $('#view').querySelector('.subtabs');
    if (tab === 'orders') slideInd(sub, 'stage', '.subtab.on');
    if (tab === 'publish') slideInd(sub, 'pubsub', '.subtab.on');
  });
}

/* ---------- СПИСОК ЗАКАЗОВ (по клиентам) ---------- */
const norm = x => String(x || '').trim().toLowerCase().replace(/^@/, '');
const itemSum = i => Number(i.price_uzs || 0) * Number(i.qty || 0);
// оплата: сколько заплатил клиент, сколько долг (старые «оплачено» без суммы считаются полностью оплаченными)
const paidOf = i => i.paid ? itemSum(i) : Math.min(Number(i.paid_uzs) || 0, itemSum(i));
const debtOf = i => Math.max(0, itemSum(i) - paidOf(i));
const isPaid = i => itemSum(i) > 0 ? debtOf(i) <= 0 : !!i.paid;
const pctOf = i => itemSum(i) ? Math.round(paidOf(i) / itemSum(i) * 100) : 0;
const payClass = i => isPaid(i) ? 'ok-t' : paidOf(i) > 0 ? 'warn-t' : 'bad-t';
const payText = i => isPaid(i) ? 'оплачено' : paidOf(i) > 0 ? `оплачено ${pctOf(i)}% · долг ${fmt(debtOf(i))}` : `не оплачено · долг ${fmt(debtOf(i))}`;
function setLocalPaid(i, amount) {
  const sum = itemSum(i);
  const a = Math.max(0, Math.min(sum, Math.round(amount)));
  i.paid_uzs = a;
  i.paid = sum > 0 && a >= sum;
}
const allItems = () => orders.flatMap(o => (o.items || []).map(i => ({ i, cid: o.client_id })));

/* прибыль позиции: сумма клиенту + добавка сверху − закуп по курсу заказа */
const rateOf = i => Number(itemRates[i.id]) || rate;
const extraOf = i => Number(itemExtra[i.id]) || 0;
const costCnyOf = i => Number(i.cost_cny || 0) * Number(i.qty || 0);
const costUzsOf = i => costCnyOf(i) * rateOf(i);
const profitOf = i => itemSum(i) + extraOf(i) - costUzsOf(i);

function profitHtml(i) {
  if (!(rateOf(i) > 0)) return '';
  const p = Math.round(profitOf(i));
  const ex = extraOf(i);
  return `<div class="pf">
    <span class="${p < 0 ? 'neg-t' : 'pos-t'}">${p < 0 ? '−' : '+'}${fmt(Math.abs(p))} сум</span>
    <button type="button" class="soft plus" onclick="openExtraSheet(${i.id})">+</button>
    <div class="m">Закуп: ${fmt(costCnyOf(i))} ${Y} (${fmt(costUzsOf(i))} сум)${ex ? ' · сверху +' + fmt(ex) : ''}</div>
  </div>`;
}

function setExtra(id, v) {
  const val = Math.max(0, Math.round(v));
  if (val) itemExtra[id] = val; else delete itemExtra[id];
  saveMap('item_extra', itemExtra);
  closeSheet();
  render();
}

function openExtraSheet(id) {
  const hit = allItems().find(x => x.i.id === id);
  if (!hit) return;
  const cur = extraOf(hit.i);
  const html = `
    <div class="pay-sum">Сверху сейчас: <b>${fmt(cur)}</b> сум</div>
    <label style="margin-top:12px">Получено сверху, сум</label>
    <div class="row"><input id="exAmt" inputmode="numeric" placeholder="20 000" style="margin:0"><button type="button" class="btn-go" id="exAdd">+ Добавить</button></div>
    <div class="item-actions">
      <button type="button" class="soft" id="ex10">+10 000</button>
      <button type="button" class="soft" id="ex20">+20 000</button>
      ${cur ? '<button type="button" class="soft danger-s" id="exRst">Сбросить</button>' : ''}
    </div>`;
  openHtmlSheet('Добавка сверху', html, wrap => {
    const w$ = s => wrap.querySelector(s);
    bindMoney(w$('#exAmt'));
    w$('#exAdd').onclick = () => {
      const a = +digits(w$('#exAmt').value) || 0;
      if (!a) { alertMsg('Впиши сумму'); return; }
      setExtra(id, cur + a);
    };
    w$('#ex10').onclick = () => setExtra(id, cur + 10000);
    w$('#ex20').onclick = () => setExtra(id, cur + 20000);
    if (w$('#exRst')) w$('#exRst').onclick = () => setExtra(id, 0);
  });
}

function groupByClient(pred) {
  const map = new Map();
  orders.forEach(o => (o.items || []).forEach(i => {
    if (!pred(i)) return;
    if (!map.has(o.client_id)) map.set(o.client_id, []);
    map.get(o.client_id).push(i);
  }));
  return [...map.entries()].map(([cid, its]) => ({ cid, its }));
}

const payOk = i => payFilter === 'all' || (payFilter === 'paid') === isPaid(i);
const cargoOk = (i, stage) => stage !== 'ordered' || cargoFilter === 'all' || (cargoFilter === 'paid') === !!i.cargo_paid;

function listHtml(stage) {
  const info = STAGES.find(x => x.k === stage);
  const groups = groupByClient(i => stageOf(i) === stage && payOk(i) && cargoOk(i, stage));
  if (!groups.length) return '<div class="empty">Здесь пока пусто</div>';
  return groups.map((g, k) => groupHtml(g, info, k)).join('');
}

// данные группы по текущим вкладке и фильтрам (для плавного раскрытия)
function groupFor(cid) {
  const info = STAGES.find(x => x.k === orderTab);
  const its = [];
  orders.forEach(o => {
    if (o.client_id === cid) (o.items || []).forEach(i => { if (stageOf(i) === orderTab && payOk(i) && cargoOk(i, orderTab)) its.push(i); });
  });
  return { g: { cid, its }, info };
}

// фильтр кнопками
function openFilterSheet() {
  const chips = (key, cur) => [['all', 'Все'], ['paid', 'Оплачено'], ['unpaid', 'Не оплачено']]
    .map(p => `<button type="button" class="size-chip ${cur === p[0] ? 'on' : ''}" data-k="${key}" data-v="${p[0]}">${p[1]}</button>`).join('');
  const html = `
    <label>Оплата товара</label>
    <div class="size-row">${chips('pay', payFilter)}</div>
    <label>Оплата карго (вкладка «В пути»)</label>
    <div class="size-row">${chips('cargo', cargoFilter)}</div>
    <button type="button" class="soft" id="flReset" style="width:100%">Сбросить фильтры</button>`;
  openHtmlSheet('Фильтр', html, wrap => {
    wrap.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      if (b.dataset.k === 'pay') payFilter = b.dataset.v; else cargoFilter = b.dataset.v;
      wrap.querySelectorAll(`[data-k="${b.dataset.k}"]`).forEach(x => x.classList.toggle('on', x === b));
      render();
    });
    wrap.querySelector('#flReset').onclick = () => { payFilter = 'all'; cargoFilter = 'all'; closeSheet(); render(); };
  });
}

function groupHtml(g, info, idx) {
  const open = openGroups.has(g.cid);
  const qty = g.its.reduce((x, i) => x + (Number(i.qty) || 0), 0);
  const unpaidItems = g.its.filter(i => !isPaid(i));
  const debt = g.its.reduce((x, i) => x + debtOf(i), 0);
  const partial = unpaidItems.some(i => paidOf(i) > 0);
  const state = unpaidItems.length
    ? `<span class="${partial ? 'warn-t' : 'bad-t'}">долг ${fmt(debt)} сум · позиций: ${unpaidItems.length}</span>`
    : '<span class="ok-t">всё оплачено</span>';
  const cargoLeft = info.k === 'ordered' ? g.its.filter(i => !i.cargo_paid).length : 0;
  const cargoLine = info.k === 'ordered'
    ? ` · <span class="${cargoLeft ? 'bad-t' : 'ok-t'}">🚚 ${cargoLeft ? 'карго: ' + cargoLeft : 'карго оплачено'}</span>` : '';

  return `<div class="card grp ${unpaidItems.length ? (partial ? 'has-part' : 'has-debt') : 'all-paid'} ${open ? 'open' : ''}" data-cid="${g.cid}" style="--i:${Math.min(idx || 0, 8)}">
    <div class="grp-head" onclick="toggleGroup(${g.cid})">
      <div style="flex:1;min-width:0">
        <div class="grp-name">${esc(clientName(g.cid))}</div>
        <div class="m">${qty} шт · ${state}${cargoLine}</div>
      </div>
      <span class="chev ${open ? 'open' : ''}">▾</span>
    </div>
    <div class="grp-collapse"><div class="grp-inner">${open ? groupBody(g, info) : ''}</div></div>
  </div>`;
}

function groupBody(g, info) {
  const allPaid = g.its.every(i => isPaid(i));
  const rows = g.its.map(i => editingItem === i.id ? editRowHtml(i) : itemRowHtml(i, info)).join('');
  const ipost = (info.k === 'ordered' || info.k === 'arrived') ? '<button class="soft" onclick="openIpost()">📮 iPost</button>' : '';
  return `<div class="grp-body">
    <div class="item-actions" style="margin:0 0 8px">
      <button class="soft" onclick="setGroupPaid(${g.cid}, '${info.k}', ${!allPaid})">${allPaid ? 'Снять оплату у всех' : '💰 Все оплачены'}</button>
      <button class="soft" onclick="addFor(${g.cid})">+ товар</button>
      <button class="soft" onclick="toggleClientPanel(${g.cid})">⚙ клиент</button>
      ${ipost}
    </div>
    ${panelClient === g.cid ? clientPanelHtml(g.cid) : ''}
    ${rows}
  </div>`;
}

function itemRowHtml(i, info) {
  const img = i.photo_url
    ? `<img src="${esc(i.photo_url)}" alt="" width="48" height="48" style="width:48px;height:48px;max-width:48px;border-radius:12px;object-fit:cover;flex-shrink:0">`
    : '<div class="noimg">🛍</div>';
  return `<div class="irow">
    ${img}
    <div style="flex:1;min-width:0">
      <div class="t">${esc(i.title)} ×${i.qty}</div>
      <div class="m">${esc(i.size)}${i.color ? ' · ' + esc(i.color) : ''} · ${fmt(itemSum(i))} сум</div>
      ${profitHtml(i)}
      <div class="swrow">${switchHtml(isPaid(i), `togglePaid(${i.id})`)}<span class="sw-t ${payClass(i)}">${payText(i)}</span><button type="button" class="soft pay-mini" onclick="openPaySheet(${i.id})">💸</button></div>
      ${info.k === 'ordered' ? `<div class="swrow">${switchHtml(i.cargo_paid, `toggleCargo(${i.id})`)}<span class="sw-t ${i.cargo_paid ? 'ok-t' : 'bad-t'}">🚚 карго ${i.cargo_paid ? 'оплачено' : 'не оплачено'}</span></div>` : ''}
      <div class="item-actions">
        ${info.next ? `<button class="btn-go" onclick="moveItem(${i.id}, '${info.next}')">${info.btn}</button>` : ''}
        <button class="soft" onclick="startEdit(${i.id})">✎</button>
        ${i.pdd_link ? `<button class="soft" onclick="openPdd(${i.id})">🔗</button>` : ''}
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
    <label>Оплачено всего, сум (исправить, если ошибся)</label><input id="ei-paid" inputmode="numeric" value="${fmtDigits(paidOf(i))}">
    <label>Ссылка Pinduoduo (по желанию)</label><input id="ei-link" type="url" placeholder="https://..." value="${esc(i.pdd_link || '')}">
    <label>Фото (выбери, если нужно заменить)</label>
    <div class="row">${i.photo_url ? `<img class="thumb" src="${esc(i.photo_url)}">` : ''}<input id="ei-photo" type="file" accept="image/*" style="margin:0"></div>
    <div class="item-actions" style="margin-top:12px">
      <button class="btn-go" id="eiSave" onclick="saveItemEdit(${i.id})">Сохранить</button>
      <button class="soft" onclick="cancelEdit()">Отмена</button>
      ${st && st.prev ? `<button class="soft" onclick="moveItem(${i.id}, '${st.prev}')">← на шаг назад</button>` : ''}
      <button class="soft danger-s" onclick="delItem(${i.id})">Удалить</button>
    </div>
  </div>`;
}

function clientPanelHtml(cid) {
  const c = clients.find(x => x.id === cid) || {};
  return `<div class="edit-box">
    <label>Имя клиента (должно быть уникальным)</label>
    <div class="row"><input id="cp-name" value="${esc(c.own_name || '')}" placeholder="Например: Эля" style="margin:0"><button class="btn-go" onclick="renameClient(${cid})">Сохранить</button></div>
    <label style="margin-top:14px">Объединить с другим клиентом</label>
    <div class="row"><input type="hidden" id="cp-merge" value=""><button type="button" class="picker empty-v" id="cpBtn" style="margin:0" onclick="pickMergeTarget(${cid})">— куда перенести —</button><button class="soft" onclick="mergeClient(${cid})">Объединить</button></div>
    <div class="m">Все заказы этого клиента перейдут выбранному. Заказы не пропадают.</div>
    <button type="button" class="soft danger-s" style="width:100%;margin-top:14px" onclick="deleteClient(${cid})">🗑 Удалить клиента и его заказы</button>
  </div>`;
}

function toggleGroup(cid) {
  const el = document.querySelector(`.grp[data-cid="${cid}"]`);
  const opening = !openGroups.has(cid);

  if (!el || tab !== 'orders') {
    if (opening) openGroups.add(cid); else { openGroups.delete(cid); if (panelClient === cid) panelClient = null; }
    render();
    return;
  }

  if (opening) {
    openGroups.add(cid);
    const inner = el.querySelector('.grp-inner');
    if (!inner.firstElementChild) {
      const { g, info } = groupFor(cid);
      inner.innerHTML = groupBody(g, info);
    }
    el.querySelector('.chev').classList.add('open');
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('open')));
  } else {
    openGroups.delete(cid);
    if (panelClient === cid) { panelClient = null; }
    el.querySelector('.chev').classList.remove('open');
    el.classList.remove('open');
  }
}

function toggleClientPanel(cid) { panelClient = panelClient === cid ? null : cid; render(); }

function addFor(cid) {
  preClient = cid;
  tab = 'add';
  render();
}

function pickMergeTarget(cid) {
  openSheet({
    title: 'Перенести заказы к…',
    search: 'Найти клиента',
    sections: [{ items: clients.filter(x => x.id !== cid).map(x => ({ value: String(x.id), label: clientName(x.id) })) }],
    onPick: v => {
      $('#cp-merge').value = v;
      $('#cpBtn').textContent = clientName(+v);
      $('#cpBtn').classList.remove('empty-v');
    }
  });
}

async function toggleCargo(id) {
  const hit = allItems().find(x => x.i.id === id);
  if (!hit) return;
  const val = !hit.i.cargo_paid;
  hit.i.cargo_paid = val;
  render();
  try { await callFn('setCargo', { ids: [id], paid: val }); }
  catch (e) { hit.i.cargo_paid = !val; render(); alertMsg('Не получилось: ' + e.message); }
}

// iPost: простая кнопка быстрого перехода
function openIpost() {
  if (!IPOST_URL) { toast('Впиши ссылку iPost в IPOST_URL (app.js)', null, 'err'); return; }
  try {
    if (/^https:\/\/t\.me\//.test(IPOST_URL) && tg.openTelegramLink) tg.openTelegramLink(IPOST_URL);
    else tg.openLink(IPOST_URL);
  } catch (_) { window.open(IPOST_URL, '_blank'); }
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
  const i = hit.i;
  const before = { paid: i.paid, paid_uzs: i.paid_uzs };
  const val = !isPaid(i);
  if (itemSum(i) === 0) i.paid = val; else setLocalPaid(i, val ? itemSum(i) : 0);
  render();
  try { await callFn('setPaid', { ids: [id], paid: val }); }
  catch (e) { i.paid = before.paid; i.paid_uzs = before.paid_uzs; render(); alertMsg('Не получилось: ' + e.message); }
}

async function setGroupPaid(cid, stage, val) {
  const its = [];
  orders.forEach(o => { if (o.client_id === cid) (o.items || []).forEach(i => { if (stageOf(i) === stage) its.push(i); }); });
  if (!its.length) return;
  const before = its.map(i => ({ paid: i.paid, paid_uzs: i.paid_uzs }));
  its.forEach(i => { if (itemSum(i) === 0) i.paid = val; else setLocalPaid(i, val ? itemSum(i) : 0); });
  render();
  try { await callFn('setPaid', { ids: its.map(i => i.id), paid: val }); }
  catch (e) { its.forEach((i, k) => { i.paid = before[k].paid; i.paid_uzs = before[k].paid_uzs; }); render(); alertMsg('Не получилось: ' + e.message); }
}

// универсальная шторка со своим содержимым
function openHtmlSheet(title, html, onMount) {
  document.querySelectorAll('.sheet').forEach(e => e.remove());
  const wrap = document.createElement('div');
  wrap.id = 'sheet';
  wrap.className = 'sheet';
  wrap.innerHTML = `<div class="sheet-bg" onclick="closeSheet()"></div>
    <div class="sheet-panel"><div class="sheet-grab"></div>
      <div class="sheet-head"><div class="sheet-title">${esc(title)}</div><button type="button" class="ghost" onclick="closeSheet()">✕</button></div>
      <div class="sheet-list" style="padding-bottom:6px">${html}</div></div>`;
  document.body.appendChild(wrap);
  if (onMount) onMount(wrap);
  return wrap;
}

// шторка «Оплата»: частичные платежи, исправление, списание остатка
function openPaySheet(id) {
  const hit = allItems().find(x => x.i.id === id);
  if (!hit) return;
  const i = hit.i, sum = itemSum(i), paid = paidOf(i), debt = debtOf(i);
  const q25 = Math.min(debt, Math.round(sum * 0.25)), q50 = Math.min(debt, Math.round(sum * 0.5));
  const html = `
    <div class="pay-sum">${esc(i.title)} · сумма <b>${fmt(sum)}</b><br>оплачено <b>${fmt(paid)}</b> (${pctOf(i)}%) · долг <b class="${debt ? 'bad-t' : 'ok-t'}">${fmt(debt)}</b> сум</div>
    ${debt ? `<div class="item-actions" style="margin:12px 0 4px">
      <button type="button" class="btn-go" id="pyRest">Остаток ${fmt(debt)}</button>
      <button type="button" class="soft" id="py25">+25% (${fmt(q25)})</button>
      <button type="button" class="soft" id="py50">+50% (${fmt(q50)})</button></div>` : ''}
    <label style="margin-top:12px">Клиент отдал сейчас, сум</label>
    <div class="row"><input id="pyAdd" inputmode="numeric" placeholder="50 000" style="margin:0"><button type="button" class="btn-go" id="pyAddBtn">Добавить</button></div>
    <label style="margin-top:14px">Исправить «оплачено всего»</label>
    <div class="row"><input id="pySet" inputmode="numeric" value="${fmtDigits(paid)}" style="margin:0"><button type="button" class="soft" id="pySetBtn">Сохранить</button></div>
    ${debt && paid > 0 ? `<button type="button" class="soft" id="pyOff" style="width:100%;margin-top:16px">Списать остаток ${fmt(debt)} (скидка)</button><div class="m" style="margin-top:6px">Цена позиции станет ${fmt(paid)} сум, долга не будет.</div>` : ''}`;

  openHtmlSheet('Оплата', html, wrap => {
    const w$ = sel => wrap.querySelector(sel);
    bindMoney(w$('#pyAdd'));
    bindMoney(w$('#pySet'));
    const apply = amt => { closeSheet(); applyPayment(id, amt); };
    if (w$('#pyRest')) w$('#pyRest').onclick = () => apply(sum);
    if (w$('#py25')) w$('#py25').onclick = () => apply(paid + q25);
    if (w$('#py50')) w$('#py50').onclick = () => apply(paid + q50);
    w$('#pyAddBtn').onclick = () => {
      const a = +digits(w$('#pyAdd').value) || 0;
      if (!a) { alertMsg('Впиши сумму'); return; }
      apply(paid + a);
    };
    w$('#pySetBtn').onclick = () => apply(+digits(w$('#pySet').value) || 0);
    if (w$('#pyOff')) w$('#pyOff').onclick = async () => {
      closeSheet();
      if (await askConfirm(`Списать долг ${fmt(debt)} сум?\nЦена позиции станет ${fmt(paid)} сум.`)) writeOffDebt(id);
    };
  });
}

async function applyPayment(id, amount) {
  const hit = allItems().find(x => x.i.id === id);
  if (!hit) return;
  const i = hit.i;
  const before = { paid: i.paid, paid_uzs: i.paid_uzs };
  setLocalPaid(i, amount);
  render();
  try {
    await callFn('setPayment', { id, paidUzs: i.paid_uzs });
    toast(isPaid(i) ? 'Оплачено полностью' : 'Оплачено ' + fmt(i.paid_uzs) + ' · долг ' + fmt(debtOf(i)));
  } catch (e) {
    i.paid = before.paid; i.paid_uzs = before.paid_uzs;
    render();
    alertMsg('Не получилось: ' + e.message);
  }
}

async function writeOffDebt(id) {
  const hit = allItems().find(x => x.i.id === id);
  if (!hit) return;
  try {
    await callFn('writeOff', { id });
    const i = hit.i;
    i.price_uzs = paidOf(i) / (Number(i.qty) || 1);
    i.paid_uzs = itemSum(i);
    i.paid = true;
    render();
    toast('Долг списан');
  } catch (e) { alertMsg('Не получилось: ' + e.message); }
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

/* ---------- УДАЛЕНИЕ КЛИЕНТОВ ---------- */
async function deleteClient(cid) {
  if (!(await askConfirm(`Удалить клиента «${clientName(cid)}» вместе со всеми его заказами?`))) return;
  try {
    await callFn('deleteClient', { id: cid });
    openGroups.delete(cid);
    if (panelClient === cid) panelClient = null;
    await loadData();
    toast('Клиент удалён');
  } catch (e) { alertMsg('Не получилось: ' + e.message); }
}

async function clearAllClients() {
  if (!(await askConfirm('Очистить список: удалить ВСЕХ клиентов со всеми заказами? Это нельзя отменить.'))) return;
  try {
    await callFn('clearClients', { confirm: true });
    openGroups.clear();
    panelClient = null;
    await loadData();
    toast('Список очищен');
  } catch (e) { alertMsg('Не получилось: ' + e.message); }
}

function openClientsManager() {
  const rows = clients.length ? clients.map(c => {
    const n = orders.filter(o => o.client_id === c.id).reduce((x, o) => x + (o.items || []).length, 0);
    return `<div class="arch-row"><div style="flex:1;min-width:0"><b>${esc(clientName(c.id))}</b><div class="m">позиций: ${n}</div></div><button type="button" class="soft danger-s" data-del="${c.id}">Удалить</button></div>`;
  }).join('') : '<div class="m">Клиентов нет</div>';
  const html = rows + (clients.length ? '<button type="button" class="soft danger-s" id="clAll" style="width:100%;margin-top:14px">Очистить всех клиентов</button>' : '');
  openHtmlSheet('Клиенты', html, wrap => {
    wrap.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { closeSheet(); await deleteClient(+b.dataset.del); });
    const a = wrap.querySelector('#clAll');
    if (a) a.onclick = async () => { closeSheet(); await clearAllClients(); };
  });
}

async function moveItem(id, stage, silent) {
  let it = null;
  orders.forEach(o => (o.items || []).forEach(i => { if (i.id === id) it = i; }));
  if (!it) return;

  const beforeKey = stageOf(it);
  const before = { stage: it.stage, ordered: it.ordered };
  it.stage = stage;
  it.ordered = stage !== 'todo';
  render(); // сразу показываем результат, не ждём сервер

  try {
    const sr = await callFn('setStage', { id, stage });
    if (sr.warning) alertMsg(sr.warning);
    if (!silent) {
      const name = (STAGES.find(x => x.k === stage) || {}).t || '';
      toast(stage === 'delivered' ? 'Выдано, позиция ушла в архив' : 'Перенесено: ' + name, () => moveItem(id, beforeKey, true));
    }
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
    paid_uzs: +digits($('#ei-paid').value) || 0,
    pdd_link: $('#ei-link').value.trim()
  };

  await guard($('#eiSave'), async () => {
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
  });
}

/* ---------- СТАТИСТИКА ---------- */
function archiveHtml() {
  const groups = groupByClient(i => stageOf(i) === 'delivered');
  if (!groups.length) return '<div class="m">Пока ничего не выдано</div>';
  return groups.map(g => {
    const qty = g.its.reduce((x, i) => x + (Number(i.qty) || 0), 0);
    const unpaid = g.its.filter(i => !isPaid(i)).length;
    const name = clientName(g.cid);
    const rows = g.its.map(i => `
      <div class="arch-row">
        <div style="flex:1;min-width:0"><b>${esc(i.title)} ×${i.qty}</b><div class="m">${esc(i.size)}${i.color ? ' · ' + esc(i.color) : ''} · ${fmt(itemSum(i))} сум · ${isPaid(i) ? '<span class="ok-t">оплачено</span>' : `<span class="bad-t">долг ${fmt(debtOf(i))}</span>`}</div></div>
        <button class="soft" onclick="moveItem(${i.id}, 'arrived')">↩ вернуть</button>
      </div>`).join('');
    return `<details class="card fold arch-grp" data-name="${esc(norm(name))}"><summary>${esc(name)}<span class="badge" style="margin-left:8px">${qty} шт</span>${unpaid ? `<span class="badge bad-b">не оплачено: ${unpaid}</span>` : ''}</summary><div class="fold-body">${rows}</div></details>`;
  }).join('');
}

function archiveScreenHtml() {
  return `
    <div class="row" style="margin-bottom:14px">
      <button class="soft" onclick="closeArchive()" style="height:46px">← Назад</button>
      <input id="archSearch" placeholder="Найти клиента" style="margin:0" autocomplete="off">
    </div>
    <div id="archList">${archiveHtml()}</div>`;
}

function bindArchive() {
  $('#archSearch').addEventListener('input', () => {
    const q = norm($('#archSearch').value);
    document.querySelectorAll('.arch-grp').forEach(d => d.classList.toggle('hide', !!q && !d.dataset.name.includes(q)));
  });
}

function openArchive() { archiveView = true; render(); window.scrollTo({ top: 0 }); }
function closeArchive() { archiveView = false; render(); }

function statHtml() {
  let costCny = 0, revUzs = 0, n = 0, debt = 0, debtN = 0, received = 0, profit = 0;
  orders.forEach(o => (o.items || []).forEach(i => {
    const dd = debtOf(i);
    received += paidOf(i);
    if (dd > 0) { debt += dd; debtN++; }
    if (stageOf(i) === 'todo') return;
    costCny += costCnyOf(i);
    revUzs += itemSum(i);
    profit += profitOf(i);
    n += Number(i.qty || 0);
  }));
  const delivered = allItems().filter(x => stageOf(x.i) === 'delivered');
  const archN = delivered.reduce((x, y) => x + (Number(y.i.qty) || 0), 0);
  const archClients = new Set(delivered.map(x => x.cid)).size;
  const cargoLeft = allItems().filter(x => stageOf(x.i) === 'ordered' && !x.i.cargo_paid).length;

  return `
    <div class="card">
      <label>Прибыль по заказанным</label>
      <div class="big ${profit >= 0 ? 'pos' : 'neg'}">${fmt(profit)} сум</div>
      <div class="conv">≈ ${rate ? fmt(profit / rate) : '—'} ${Y}</div>
    </div>
    <div class="card">
      <label>Клиенты должны (не оплачено)</label>
      <div class="big ${debt ? 'neg' : 'pos'}">${fmt(debt)} сум</div>
      <div class="conv">позиций с долгом: ${debtN} · получено: ${fmt(received)} сум<br>🚚 карго не оплачено (в пути): ${cargoLeft}</div>
    </div>
    <div class="g2">
      <div class="card"><label>Выручка</label><div><b>${fmt(revUzs)}</b> сум</div></div>
      <div class="card"><label>Закупка</label><div><b>${fmt(costCny)}</b> ${Y}</div></div>
    </div>
    <div class="card"><label>Штук заказано</label><div class="big">${n}</div></div>
    <div class="card calc-card ${calcMarkup ? 'mk' : ''}" id="calcCard">
      <div class="calc-title" id="calcTitle"><label style="margin:0">Калькулятор</label><button type="button" class="yuan-btn" id="yuanBtn" aria-label="¥">¥</button><button type="button" class="soft mk-plus" id="mkBtn" aria-label="Настройка">+</button></div>
      <input id="cc" type="number" inputmode="decimal" placeholder="Сумма в юанях">
      <div class="conv" id="cr">= 0 сум</div>
      <input id="cu" inputmode="numeric" placeholder="Сумма в сумах">
      <div class="conv" id="cr2">= 0 ${Y}</div>
    </div>
    <div class="card">
      <div class="row sp">
        <div style="display:flex;gap:12px;align-items:center">
          <div class="sec-ic">👥</div>
          <div><div class="sec-t">Клиенты</div><div class="sec-s">всего: ${clients.length} · удалить или очистить</div></div>
        </div>
        <button class="btn-go" onclick="openClientsManager()">Управление</button>
      </div>
    </div>
    <div class="card">
      <div class="row sp">
        <div style="display:flex;gap:12px;align-items:center">
          <div class="sec-ic">📦</div>
          <div><div class="sec-t">Архив</div><div class="sec-s">выдано: ${archN} шт · клиентов: ${archClients}</div></div>
        </div>
        <button class="btn-go" onclick="openArchive()">Открыть</button>
      </div>
    </div>`;
}

function calcResult() {
  const v = +$('#cc').value || 0;
  $('#cr').textContent = '= ' + fmt(v ? v * rate + (calcMarkup ? markupAmt : 0) : 0) + ' сум';
}

function toggleCalcMode() {
  calcMarkup = !calcMarkup;
  localStorage.setItem('calc_mode', calcMarkup ? '1' : '0');
  document.body.classList.toggle('calc-private', calcMarkup);
  try { if (tg.HapticFeedback) tg.HapticFeedback.impactOccurred(calcMarkup ? 'heavy' : 'light'); } catch (_) {}
  const card = $('#calcCard');
  if (card) card.classList.toggle('mk', calcMarkup);
  if ($('#cc')) calcResult();
}

function openMarkupSheet() {
  openHtmlSheet('Поправка', `<label>Сумма, сум</label><input id="mkAmt" inputmode="numeric" value="${fmtDigits(markupAmt)}"><button type="button" class="main" id="mkSave">Сохранить</button>`, wrap => {
    bindMoney(wrap.querySelector('#mkAmt'));
    wrap.querySelector('#mkSave').onclick = () => {
      markupAmt = +digits(wrap.querySelector('#mkAmt').value) || 0;
      localStorage.setItem('calc_markup', markupAmt);
      closeSheet();
      if ($('#cc')) calcResult();
    };
  });
}

function bindStatCalc() {
  $('#cc')?.addEventListener('input', calcResult);
  bindMoney($('#cu'), () => {
    $('#cr2').innerHTML = '= ' + (rate ? ((+digits($('#cu').value) || 0) / rate).toFixed(1) : 0) + ' ' + Y;
  });

  // скрытое переключение: удерживай «Калькулятор» или значок ¥ 0,7 сек; «+» рядом открывает размер наценки
  const t = $('#calcTitle');
  if (!t) return;
  let timer = null;
  t.addEventListener('pointerdown', () => { clearTimeout(timer); timer = setTimeout(() => toggleCalcMode(), 700); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => t.addEventListener(ev, () => clearTimeout(timer)));
  const mk = $('#mkBtn');
  mk.addEventListener('pointerdown', e => e.stopPropagation());
  mk.addEventListener('click', openMarkupSheet);
}

/* ---------- ФОРМА ЗАКАЗА ---------- */
function formHtml() {
  return `
    <div class="card">
      <label>Клиент</label>
      <input type="hidden" id="cl" value="">
      <button type="button" class="picker empty-v" id="clBtn">➕ Новый клиент</button>
      <div id="newc">
        <label>Ник в Телеграме</label>
        <input id="un" placeholder="@username">
        <label>Своё имя для клиента</label>
        <input id="on" placeholder="Например, Азиза">
        <div class="dup-hint hide" id="dupHint"></div>
      </div>
    </div>

    <div class="card">
      <label>Артикул из канала (по желанию)</label>
      <div class="row"><input id="art" inputmode="numeric" placeholder="02971" style="margin:0" autocomplete="off"><button type="button" class="btn-go" id="artBtn">Найти</button></div>
      <div class="m" id="artInfo" style="margin-bottom:12px"></div>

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

      <label>Категория (по ней подберутся размеры)</label>
      <input type="hidden" id="ocat" value="">
      <button type="button" class="picker empty-v" id="ocatBtn">Выбрать категорию</button>

      <div class="g2">
        <div><label>Размер</label><input id="sz"></div>
        <div><label>Цвет</label><input id="co"></div>
      </div>
      <div class="size-row" id="oSizeRow"></div>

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

      <label style="margin-top:14px">Оплата клиента (процент от суммы позиции)</label>
      <div class="size-row" id="payRow"></div>
      <div class="row" style="margin-bottom:8px"><input id="payCustom" inputmode="numeric" placeholder="Свой процент, например 65" style="margin:0" autocomplete="off"><button type="button" class="soft" id="payCustomBtn" style="height:46px">OK</button></div>
      <div class="conv" id="payHint" style="margin-top:0">Оплата: 0%</div>

      <div class="conv" id="hn">Закупка ≈ 0 сум</div>
      <button class="soft" style="margin-top:12px;width:100%" id="more">+ Добавить в список (ещё размер/цвет)</button>
    </div>

    <div id="dr"></div>
    <button class="main" id="save">Сохранить заказ</button>`;
}

function bindForm() {
  $('#clBtn').onclick = openClientSheet;
  $('#ocatBtn').onclick = () => openCategorySheet($('#ocat').value, setOrderCategory);
  $('#ph').onchange = () => renderFilePreviews($('#ph'), 'phPreview', 'phLabel', 'Нажми, чтобы загрузить картинку');
  $('#artBtn').onclick = lookupArt;
  $('#art').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); lookupArt(); } });
  $('#cy').oninput = () => { $('#hn').textContent = 'Закупка ≈ ' + fmt((+$('#cy').value || 0) * rate) + ' сум за шт'; };
  bindMoney($('#pu'));
  $('#pu').addEventListener('input', updatePayHint);
  $('#qt').addEventListener('input', updatePayHint);
  $('#payCustomBtn').onclick = () => {
    payPct = Math.min(100, Math.max(0, +digits($('#payCustom').value) || 0));
    $('#payCustom').value = '';
    renderPayChips();
  };
  renderPayChips();
  ['un', 'on'].forEach(id => $('#' + id).addEventListener('input', checkDup));
  $('#sz').addEventListener('input', renderOrderSizeChips);
  $('#more').onclick = () => guard($('#more'), pushDraft);
  $('#save').onclick = saveOrder;
  renderOrderSizeChips();
  drawDraft();
}

/* заказ по артикулу: тянем данные поста из канала */
async function lookupArt() {
  if (artLooking) return;
  const n = +digits($('#art').value);
  if (!n) { alertMsg('Введи артикул, например 02971'); return; }
  artLooking = true;
  const btn = $('#artBtn');
  btn.disabled = true;
  btn.textContent = '…';
  try {
    const r = await callFn('lookupArticle', { article: n }, 60000);

    // размеры, которые есть в наличии
    const rawSizes = String(r.sizes || '');
    const core = rawSizes.replace(/\s*[—-]\s*маломерк.*$/i, '').trim();
    artSizes = core.toLowerCase().startsWith(NO_SIZE) ? [NO_SIZE] : core.split('•').map(x => x.trim()).filter(Boolean);

    artPhoto = r.photoUrl || null;
    const cat = String(r.category || '').trim();
    $('#ti').value = cat ? cat.charAt(0).toUpperCase() + cat.slice(1) : '';
    if (r.price) $('#pu').value = fmtDigits(r.price);
    if (r.link) $('#pl').value = r.link;
    $('#sz').value = '';
    setOrderCategory(cat);
    updatePayHint();

    if (artPhoto) {
      $('#ph').value = '';
      const box = $('#phPreview');
      box.classList.remove('hide');
      box.innerHTML = `<div class="preview-thumb"><img src="${esc(artPhoto)}"></div>`;
      $('#phLabel').textContent = 'Фото из каталога ✓';
      document.querySelector('[data-for="ph"]').classList.add('has-file');
    }
    $('#artInfo').textContent = `${artLabel(n)} · размеры: ${rawSizes || '—'}` + (artPhoto ? '' : ' · фото не нашлось, выбери вручную');
    toast('Данные товара подставлены');
  } catch (e) {
    artSizes = [];
    artPhoto = null;
    $('#artInfo').textContent = '';
    alertMsg(e.message);
  } finally {
    artLooking = false;
    btn.disabled = false;
    btn.textContent = 'Найти';
  }
}

function renderPayChips() {
  const row = $('#payRow');
  if (!row) return;
  const list = PAY_PRESETS.includes(payPct) ? PAY_PRESETS : [...PAY_PRESETS, payPct].sort((a, b) => a - b);
  row.innerHTML = list.map(p => `<button type="button" class="size-chip ${payPct === p ? 'on' : ''}" data-p="${p}">${p}%${p > 0 && p < 100 ? `<small>долг ${100 - p}%</small>` : ''}</button>`).join('');
  row.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { payPct = +b.dataset.p; renderPayChips(); });
  updatePayHint();
}

function updatePayHint() {
  const h = $('#payHint');
  if (!h) return;
  const sum = (+digits($('#pu').value) || 0) * (+$('#qt').value || 1);
  const paid = Math.round(sum * payPct / 100);
  h.innerHTML = sum
    ? `Сумма ${fmt(sum)} · оплачено <b>${fmt(paid)}</b> (${payPct}%) · долг <b class="${sum - paid ? 'bad-t' : 'ok-t'}">${fmt(sum - paid)}</b> сум`
    : `Оплата: ${payPct}%. Впиши цену, и я посчитаю долг`;
}

function setOrderCategory(name) {
  $('#ocat').value = name || '';
  const b = $('#ocatBtn');
  b.textContent = name || 'Выбрать категорию';
  b.classList.toggle('empty-v', !name);
  const cur = $('#sz').value.trim();
  const allowed = artSizes.length ? artSizes : sizeBase(name);
  if (cur && !allowed.includes(cur) && cur !== NO_SIZE) $('#sz').value = '';
  renderOrderSizeChips();
}

// размер в заказе один: выбираем кнопкой (можно и вписать руками)
function renderOrderSizeChips() {
  const row = $('#oSizeRow');
  if (!row) return;
  const cat = $('#ocat').value;
  if (!cat && !artSizes.length) { row.innerHTML = ''; return; }
  const cur = $('#sz').value.trim();
  const list = artSizes.length ? artSizes : [...sizeBase(cat), NO_SIZE];
  row.innerHTML = list.map(v => `<button type="button" class="size-chip ${cur === v ? 'on' : ''}" data-v="${esc(v)}">${esc(v)}</button>`).join('');
  row.querySelectorAll('.size-chip').forEach(b => b.onclick = () => {
    $('#sz').value = $('#sz').value.trim() === b.dataset.v ? '' : b.dataset.v;
    renderOrderSizeChips();
  });
}

async function pushDraft() {
  if (pushBusy) return;
  if (!$('#ti').value.trim()) { alertMsg('Впиши название'); return; }
  pushBusy = true;
  try {
    const file = $('#ph').files[0];
    const up = file ? await uploadFile(file, 'item') : null;
    const url = (up && up.url) || artPhoto || lastPhoto;
    lastPhoto = url;

    draft.push({
      photo_url: url,
      title: $('#ti').value.trim(),
      size: $('#sz').value.trim(),
      color: $('#co').value.trim(),
      qty: +$('#qt').value || 1,
      cost_cny: +$('#cy').value || 0,
      price_uzs: +digits($('#pu').value) || 0,
      pdd_link: $('#pl').value.trim(),
      paid_uzs: Math.round((+digits($('#pu').value) || 0) * (+$('#qt').value || 1) * payPct / 100)
    });

    $('#sz').value = '';
    $('#co').value = '';
    renderOrderSizeChips();
    $('#qt').value = 1;
    $('#ph').value = '';
    $('#pl').value = '';
    renderFilePreviews($('#ph'), 'phPreview', 'phLabel', 'Нажми, чтобы загрузить картинку');
    drawDraft();
  } catch (e) { alertMsg('Ошибка загрузки фото: ' + e.message); }
  finally { pushBusy = false; }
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
  box.innerHTML = `⚠️ Такой клиент уже есть: <b>${esc(clientName(c.id))}</b>. <button type="button" class="soft" id="dupPick">Выбрать его</button>`;
  $('#dupPick').onclick = () => {
    setClient(c.id);
    $('#un').value = '';
    $('#on').value = '';
    box.classList.add('hide');
  };
}

function drawDraft() {
  const d = $('#dr');
  if (!d) return;
  d.innerHTML = draft.map((x, k) => {
    const sum = (Number(x.price_uzs) || 0) * (Number(x.qty) || 1);
    const pct = sum ? Math.round((Number(x.paid_uzs) || 0) / sum * 100) : 0;
    return `
    <div class="card row sp">
      <div>${esc(x.title)} ×${x.qty}<div class="m">${esc(x.size)} · ${esc(x.color)} · оплачено ${pct}%${sum && pct < 100 ? ' · долг ' + fmt(sum - (Number(x.paid_uzs) || 0)) : ''}</div></div>
      <button class="soft" onclick="removeDraft(${k})">✕</button>
    </div>`;
  }).join('');
}

function removeDraft(k) { draft.splice(k, 1); drawDraft(); }

async function saveOrder() {
  if (saving) return;          // повторное нажатие игнорируем
  saving = true;
  const btn = $('#save');
  btn.disabled = true;
  btn.textContent = 'Сохраняю...';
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

    if (!orderReqId) orderReqId = Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    await callFn('saveOrder', { reqId: orderReqId, clientId: cid || null, newClient: nc, items: draft });

    draft = [];
    lastPhoto = null;
    artPhoto = null;
    artSizes = [];
    orderReqId = null;
    delete panes.add; // после сохранения форма заказа начинается с чистого листа
    payPct = 0;
    preClient = null;
    tab = 'orders';
    orderTab = 'todo';
    await loadData();
    alertMsg('Заказ сохранён');
  } catch (e) {
    alertMsg('Ошибка: ' + e.message);
  } finally {
    saving = false;
    const b = $('#save');
    if (b) { b.disabled = false; b.textContent = 'Сохранить заказ'; }
  }
}

/* ---------- ПУБЛИКАЦИЯ: РАЗМЕТКА ---------- */
function publishHtml() {
  pubSizes.clear();
  colorFiles = [];
  extraSizes = [];
  smallFit = false;

  return `
    <div class="subtabs">
      <button class="subtab ${pubTab === 'card' ? 'on' : ''}" data-pub-tab="card">Карточка</button>
      <button class="subtab ${pubTab === 'tpl' ? 'on' : ''}" data-pub-tab="tpl">Шаблон</button>
    </div>

    <div id="pubCard" class="${pubTab === 'card' ? '' : 'hide'}">

      <div class="banner hide" id="editBanner">
        <div>✏️</div>
        <div>Редактирование <b id="editTitle"></b><div class="m" id="editInfo"></div></div>
        <button class="soft" id="editCancel">Отмена</button>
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
        <input type="hidden" id="pubCategory" value="">
        <button type="button" class="picker empty-v" id="catBtn">Выбрать категорию</button>

        <label>Цена, сум</label>
        <input id="pubPrice" inputmode="numeric" autocomplete="off" placeholder="160 000">
        <div class="price-hint" id="pubPriceHint"></div>

        <label>Размеры (нажми, чтобы выбрать)</label>
        <div class="size-row" id="sizeRow"></div>
        <div class="row" style="margin-bottom:6px"><input id="pubSizeCustom" placeholder="Свой размер, например 42–44" style="margin:0" autocomplete="off"><button type="button" class="soft" id="addSizeBtn" style="height:46px">＋</button></div>
        <div class="swrow big"><button type="button" class="sw" id="smallFitBtn" role="switch" aria-checked="false"><span></span></button><span class="sw-t">Маломерка (детская вещь)</span></div>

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
            <div class="m">Пост уйдёт сам, даже если приложение закрыто. Несколько карточек на одно время выходят одна за другой с короткой паузой.</div>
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
          <button class="soft" id="edLoadBtn" style="height:46px">Открыть</button>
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
          <button class="soft" id="resetTplBtn">Сброс</button>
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
    sizes: buildSizes(),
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

function syncSizeChips() { renderSizeChips(); }

function renderSizeChips() {
  const row = $('#sizeRow');
  if (!row) return;
  const cat = $('#pubCategory').value;
  if (!cat) { row.innerHTML = '<div class="m">Сначала выбери категорию, и появятся размеры</div>'; return; }
  const base = sizeBase(cat);
  const opts = [...base, ...extraSizes.filter(x => !base.includes(x)), NO_SIZE];
  row.innerHTML = opts.map(v => `<button type="button" class="size-chip ${pubSizes.has(v) ? 'on' : ''}" data-size="${esc(v)}">${esc(v)}</button>`).join('');
  row.querySelectorAll('.size-chip').forEach(chip => chip.onclick = () => {
    const v = chip.dataset.size;
    if (v === NO_SIZE) {
      if (pubSizes.has(NO_SIZE)) pubSizes.delete(NO_SIZE); else { pubSizes.clear(); pubSizes.add(NO_SIZE); }
    } else {
      pubSizes.delete(NO_SIZE);
      if (pubSizes.has(v)) pubSizes.delete(v); else pubSizes.add(v);
    }
    renderSizeChips();
    updateCardPreview();
    savePubDraft();
  });
}

function setCategory(name, keepSizes) {
  $('#pubCategory').value = name || '';
  const btn = $('#catBtn');
  btn.textContent = name || 'Выбрать категорию';
  btn.classList.toggle('empty-v', !name);
  if (!keepSizes) {
    pubSizes.clear();
    extraSizes = [];
    smallFit = false;
    const sf = $('#smallFitBtn');
    if (sf) { sf.classList.remove('on'); sf.setAttribute('aria-checked', 'false'); }
  }
  renderSizeChips();
  updateCardPreview();
}

// итоговая строка размеров для поста
function buildSizes() {
  let text;
  if (pubSizes.has(NO_SIZE)) {
    text = NO_SIZE_TEXT;
  } else {
    const base = sizeBase($('#pubCategory').value);
    const ordered = [...base.filter(x => pubSizes.has(x)), ...extraSizes.filter(x => pubSizes.has(x) && !base.includes(x))];
    pubSizes.forEach(x => { if (!ordered.includes(x)) ordered.push(x); });
    text = ordered.join(' • ');
  }
  if (smallFit && text && !pubSizes.has(NO_SIZE)) text += ' — ' + SMALL_FIT_TEXT;
  return text;
}

function addCustomSize() {
  const v = $('#pubSizeCustom').value.trim();
  if (!v) return;
  if (!$('#pubCategory').value) { alertMsg('Сначала выбери категорию'); return; }
  pubSizes.delete(NO_SIZE);
  pubSizes.add(v);
  if (!sizeBase($('#pubCategory').value).includes(v) && !extraSizes.includes(v)) extraSizes.push(v);
  $('#pubSizeCustom').value = '';
  renderSizeChips();
  updateCardPreview();
  savePubDraft();
}

function setSmallFit(on) {
  smallFit = !!on;
  const b = $('#smallFitBtn');
  if (b) { b.classList.toggle('on', smallFit); b.setAttribute('aria-checked', smallFit ? 'true' : 'false'); }
  updateCardPreview();
  savePubDraft();
}

/* черновик (текст, цена, размеры) переживает закрытие приложения */
function savePubDraft() {
  if (editArticle) return;
  try {
    localStorage.setItem('pub_draft', JSON.stringify({
      category: $('#pubCategory').value, price: $('#pubPrice').value, link: $('#pubLink').value,
      sizes: [...pubSizes], extra: extraSizes, small: smallFit
    }));
  } catch (_) {}
}

function restorePubDraft() {
  try {
    const d = JSON.parse(localStorage.getItem('pub_draft') || 'null');
    if (!d) return;
    extraSizes = d.extra || [];
    (d.sizes || []).forEach(x => pubSizes.add(x));
    setCategory(d.category || '', true);
    $('#pubPrice').value = fmtDigits(d.price || '');
    $('#pubLink').value = d.link || '';
    setSmallFit(!!d.small);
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
  setCategory('');
  $('#pubPrice').value = '';
  $('#pubLink').value = '';
  pubSizes.clear();
  extraSizes = [];
  setSmallFit(false);
  renderSizeChips();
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

    const rawSizes = String(p.sizes || '');
    const core = rawSizes.replace(/\s*[—-]\s*маломерк.*$/i, '').trim();
    const catName = String(p.category || '').replace(/_/g, ' ');
    if (core.toLowerCase().startsWith(NO_SIZE)) pubSizes.add(NO_SIZE);
    else core.split('•').map(x => x.trim()).filter(Boolean).forEach(x => { pubSizes.add(x); if (!sizeBase(catName).includes(x)) extraSizes.push(x); });
    setCategory(catName, true);
    setSmallFit(/маломерк/i.test(rawSizes));
    $('#pubPrice').value = fmtDigits(p.price || '');
    $('#pubLink').value = p.link || '';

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
    category: $('#pubCategory').value.trim().replace(/\s+/g, '_'),
    price: digits($('#pubPrice').value),
    sizes: buildSizes(),
    link: $('#pubLink').value.trim()
  };
}

async function submitCard() {
  if (pubBusy) return;        // повторное нажатие игнорируем
  pubBusy = true;
  try {
    if (editArticle) await saveEdit();
    else await publishCard();
  } finally { pubBusy = false; }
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
    const fireBtn = s.status === 'firing' ? '' : `<button class="soft" onclick="fireNow(${s.id}, this)">${s.status === 'failed' ? 'Ещё раз' : 'Сейчас'}</button>`;
    const cancelBtn = s.status === 'firing' ? '' : `<button class="soft" onclick="cancelSched(${s.id})">Отменить</button>`;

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

async function fireNow(id, btn) {
  await guard(btn, async () => {
    try {
      const r = await callFn('fire', { id }, 60000);
      if (r.article) lastPublishedArticle = Math.max(lastPublishedArticle, Number(r.article));
      await refreshScheduled();
      alertMsg('Опубликовано: ' + artLabel(r.article) + (r.colors_error ? '\nРасцветки не прикрепились: ' + r.colors_error : ''));
    } catch (e) {
      await refreshScheduled();
      alertMsg('Не получилось: ' + e.message);
    }
  });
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
    slideInd($('#view').querySelector('.subtabs'), 'pubsub', '.subtab.on');
  });

  bindMoney($('#pubPrice'), () => { updatePriceHint(); updateCardPreview(); savePubDraft(); });

  $('#catBtn').onclick = () => openCategorySheet($('#pubCategory').value, v => { setCategory(v); savePubDraft(); });
  $('#addSizeBtn').onclick = addCustomSize;
  $('#smallFitBtn').onclick = () => setSmallFit(!smallFit);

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

  renderSizeChips();
  restorePubDraft();
  updateCardPreview();
  updateTplPreview();
  updatePublishButton();
}

/* ---------- СТАРТ ---------- */
document.querySelectorAll('.tab').forEach(b => b.onclick = () => { tab = b.dataset.t; archiveView = false; closeSheet(); render(); });

$('#themeBtn').onclick = () => {
  theme = theme === 'light' ? 'dark' : 'light';
  localStorage.setItem('theme', theme);
  applyTheme();
};
$('#rate').onclick = () => loadRate();

// метка версии: по ней видно, что загрузился новый код
document.querySelector('.hd-left').insertAdjacentHTML('beforeend', '<div class="ver">v' + APP_VERSION + '</div>');

applyTheme();
requestAnimationFrame(() => slideInd($('.tabs'), 'main', '.tab.on'));
window.addEventListener('resize', () => slideInd($('.tabs'), 'main', '.tab.on'));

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
