
/* =====================================================
   VΛNTR — РЕДАКТИРОВАНИЕ ОПУБЛИКОВАННЫХ ТОВАРОВ
   ===================================================== */

let publishedPosts = [];
let editingPost = null;
let editingSizes = new Set();

const originalPublishHtml = publishHtml;
const originalBindPublish = bindPublish;

async function loadPublishedPosts() {
  const { data, error } = await db
    .from('posts')
    .select('*')
    .order('article', { ascending: false });

  if (error) throw error;

  publishedPosts = data || [];
  return publishedPosts;
}

function publishedPostsHtml() {
  if (!publishedPosts.length) {
    return '<div class="empty">Опубликованных товаров пока нет</div>';
  }

  return publishedPosts.map(post => `
    <div class="card">
      <div class="row sp">
        <b>${esc('N°' + String(post.article).padStart(5, '0'))}</b>
        <span class="badge g">Опубликован</span>
      </div>
      <div class="m">${esc(post.category || '')}</div>
      <div style="margin-top:8px">
        <b>${fmt(post.price)} сум</b>
        <div class="m">Размеры: ${esc(post.sizes || '—')}</div>
      </div>
      <button class="ghost" style="width:100%;margin-top:12px"
        data-edit-post="${post.article}">
        ✏️ Редактировать публикацию
      </button>
    </div>
  `).join('');
}

function editPostFormHtml(post) {
  const sizes = String(post.sizes || '')
    .split('•')
    .map(x => x.trim())
    .filter(Boolean);

  editingSizes = new Set(sizes);

  return `
    <div class="card">
      <div class="sec">
        <div class="sec-ic">✏️</div>
        <div>
          <div class="sec-t">
            Редактирование ${esc('N°' + String(post.article).padStart(5, '0'))}
          </div>
          <div class="sec-s">
            Изменения будут внесены в существующие публикации
          </div>
        </div>
      </div>

      <label>Категория</label>
      <input id="editCategory" value="${esc(post.category || '')}">

      <label>Цена, сум</label>
      <input id="editPrice" inputmode="numeric"
        value="${esc(post.price || '')}">

      <label>Размеры</label>
      <div class="size-row">
        ${SIZES.map(size => `
          <button type="button"
            class="size-chip ${editingSizes.has(size) ? 'on' : ''}"
            data-edit-size="${size}">
            ${size}
          </button>
        `).join('')}
      </div>

      <label>Ссылка на Pin-Duoduo</label>
      <input id="editLink" type="url"
        value="${esc(post.link || '')}"
        placeholder="https://...">

      <label>Новая главная фотография (необязательно)</label>
      <input id="editPhoto" class="file-input-hidden"
        type="file" accept="image/*">

      <label for="editPhoto" class="file-drop">
        <div class="file-drop-icon">🖼️</div>
        <div class="file-drop-text">
          <div class="file-drop-title">Заменить фотографию</div>
          <div class="file-drop-sub" id="editPhotoLabel">
            Оставь пустым, чтобы сохранить старое фото
          </div>
        </div>
      </label>

      <div class="preview-strip hide" id="editPhotoPreview"></div>

      <button class="main" id="savePostChanges">
        Сохранить изменения
      </button>

      <button class="ghost" id="cancelPostEdit"
        style="width:100%;margin-top:10px">
        Назад к публикациям
      </button>
    </div>
  `;
}

function renderPublishedEditor() {
  const box = document.getElementById('publishedPostsList');
  const editor = document.getElementById('publishedPostEditor');

  if (!box || !editor) return;

  box.innerHTML = publishedPostsHtml();

  box.querySelectorAll('[data-edit-post]').forEach(button => {
    button.onclick = () => {
      const article = Number(button.dataset.editPost);
      editingPost = publishedPosts.find(
        p => Number(p.article) === article
      );

      if (!editingPost) return;

      box.classList.add('hide');
      editor.classList.remove('hide');
      editor.innerHTML = editPostFormHtml(editingPost);

      bindPostEditor();
    };
  });
}

function bindPostEditor() {
  document.querySelectorAll('[data-edit-size]').forEach(button => {
    button.onclick = () => {
      const size = button.dataset.editSize;

      if (editingSizes.has(size)) {
        editingSizes.delete(size);
      } else {
        editingSizes.add(size);
      }

      button.classList.toggle('on', editingSizes.has(size));
    };
  });

  $('#editPhoto').onchange = () => {
    renderFilePreviews(
      $('#editPhoto'),
      'editPhotoPreview',
      'editPhotoLabel',
      'Оставь пустым, чтобы сохранить старое фото'
    );
  };

  $('#savePostChanges').onclick = savePostChanges;

  $('#cancelPostEdit').onclick = () => {
    editingPost = null;
    $('#publishedPostEditor').classList.add('hide');
    $('#publishedPostsList').classList.remove('hide');
  };
}

async function savePostChanges() {
  if (!editingPost) return;

  const button = $('#savePostChanges');

  const category = $('#editCategory').value.trim();
  const price = digits($('#editPrice').value);
  const sizes = SIZES.filter(s => editingSizes.has(s)).join(' • ');
  const link = $('#editLink').value.trim();
  const file = $('#editPhoto').files[0];

  if (!category || !price || !sizes) {
    alertMsg('Укажи категорию, цену и хотя бы один размер');
    return;
  }

  if (link && !/^https?:\/\/\S+$/i.test(link)) {
    alertMsg('Проверь ссылку');
    return;
  }

  const ok = await askConfirm(
    'Изменить публикацию ' +
    'N°' + String(editingPost.article).padStart(5, '0') +
    '?\n\nИзменения будут отправлены в Telegram.'
  );

  if (!ok) return;

  button.disabled = true;
  button.textContent = 'Сохраняю...';

  let uploaded = null;

  try {
    if (file) {
      uploaded = await uploadFile(file, 'post');
    }

    await callPublishFunction({
      action: 'edit',
      article: editingPost.article,
      category,
      price,
      sizes,
      link,
      photoUrl: uploaded?.url || ''
    });

    editingPost = null;

    await loadPublishedPosts();

    $('#publishedPostEditor').classList.add('hide');
    $('#publishedPostsList').classList.remove('hide');

    renderPublishedEditor();

    alertMsg('Публикация успешно обновлена!');
  } catch (error) {
    if (uploaded?.name) {
      await removeUploaded([uploaded.name]);
    }

    alertMsg('Ошибка редактирования: ' + error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Сохранить изменения';
  }
}

/* ---------- ДОБАВЛЯЕМ ВКЛАДКУ ---------- */

publishHtml = function() {
  const html = originalPublishHtml();

  return html.replace(
    '<div id="pubCard"',
    `
    <button class="subtab" id="publishedPostsTab">
      Мои публикации
    </button>
    <div id="publishedPostsPanel" class="hide">
      <div id="publishedPostsList"></div>
      <div id="publishedPostEditor" class="hide"></div>
    </div>

    <div id="pubCard"
    `
  );
};

bindPublish = function() {
  originalBindPublish();

  const tabButton = $('#publishedPostsTab');
  if (!tabButton) return;

  tabButton.onclick = async () => {
    $('#pubCard').classList.add('hide');
    $('#pubTpl').classList.add('hide');
    $('#publishedPostsPanel').classList.remove('hide');

    document.querySelectorAll('[data-pub-tab]').forEach(b => {
      b.classList.remove('on');
    });

    tabButton.classList.add('on');

    const list = $('#publishedPostsList');
    list.innerHTML = '<div class="empty">Загружаю публикации...</div>';

    try {
      await loadPublishedPosts();
      renderPublishedEditor();
    } catch (error) {
      list.innerHTML =
        '<div class="empty">Ошибка: ' +
        esc(error.message) + '</div>';
    }
  };

  document.querySelectorAll('[data-pub-tab]').forEach(button => {
    button.addEventListener('click', () => {
      $('#publishedPostsPanel').classList.add('hide');
      tabButton.classList.remove('on');
    });
  });
};
