// LocalMind Dashboard Logic - v5.1 (Drag-to-Delete Trash)

let allItems = [];
let currentItem = null;
let deleteId = null;

let grid, detailModal, addModal, deleteModal, filterMenu, trashBin;

document.addEventListener('DOMContentLoaded', () => {
  grid = document.getElementById('grid');
  detailModal = document.getElementById('detail-modal');
  addModal = document.getElementById('add-modal');
  deleteModal = document.getElementById('delete-modal');
  filterMenu = document.getElementById('filter-menu');
  trashBin = document.getElementById('trash-bin');

  loadItems();
  setupEvents();
  setupDragAndDrop();
  setupTrashBin();
});

function loadItems() {
  chrome.storage.local.get(["items"], (result) => {
    allItems = result.items || [];
    const sorted = allItems.slice().sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return new Date(b.date) - new Date(a.date);
    });
    render(sorted);
  });
}

function closeAllModals() {
    if (detailModal) detailModal.classList.add('hidden');
    if (addModal) addModal.classList.add('hidden');
    if (deleteModal) deleteModal.classList.add('hidden');
    if (filterMenu) filterMenu.classList.add('hidden');
    currentItem = null;
}

async function captureVideoMetadata(file) {
    return new Promise((resolve) => {
        const video = document.createElement('video');
        video.preload = 'metadata';
        video.muted = true;
        const url = URL.createObjectURL(file);
        video.src = url;
        const timeout = setTimeout(() => { URL.revokeObjectURL(url); resolve({ thumbnail: '', isVertical: false }); }, 3000);
        video.onloadedmetadata = () => {
            const isVertical = video.videoHeight > video.videoWidth;
            video.currentTime = Math.min(video.duration / 2, 1);
            video.onseeked = () => {
                clearTimeout(timeout);
                const canvas = document.createElement('canvas');
                const scale = 400 / Math.max(video.videoWidth, video.videoHeight);
                canvas.width = video.videoWidth * scale; canvas.height = video.videoHeight * scale;
                const ctx = canvas.getContext('2d'); ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const thumbnail = canvas.toDataURL('image/jpeg', 0.7); URL.revokeObjectURL(url); resolve({ thumbnail, isVertical });
            };
        };
        video.onerror = () => { clearTimeout(timeout); URL.revokeObjectURL(url); resolve({ thumbnail: '', isVertical: false }); };
    });
}

function render(items) {
  if (!grid) return;
  grid.innerHTML = '';
  if (items.length === 0) {
    grid.innerHTML = `<div class="empty-state"><h3>Your mind is empty.</h3><p>Save pages or click + to add your very first memory.</p></div>`;
    return;
  }

  items.forEach(item => {
    const card = document.createElement('div');
    const isNote = item.type === 'note';
    const isTodo = item.type === 'todo';
    const isMusic = item.type === 'music';
    const isVideo = item.type === 'video';
    const isMovie = item.type === 'movie';
    const isShorts = item.url && item.url.includes('/shorts/');
    const isVertical = isShorts || item.isVertical;

    card.className = `card ${isNote ? 'is-note' : ''} ${isTodo ? 'is-todo' : ''} ${isMusic ? 'is-music' : ''}`;
    card.setAttribute('draggable', 'true');
    card.dataset.id = item.id;

    card.addEventListener('click', () => openDetail(item));
    card.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', item.id);
        e.dataTransfer.effectAllowed = 'move';
        card.style.opacity = '0.4';
    });
    card.addEventListener('dragend', () => { card.style.opacity = '1'; });

    let imgHTML = '';
    if (!isNote && !isTodo) {
        let thumb = item.image;
        const vidId = getYouTubeId(item.url);
        if (vidId && (!thumb || thumb.includes('logo'))) thumb = `https://img.youtube.com/vi/${vidId}/maxresdefault.jpg`;
        if (thumb) {
            let imgStyle = '';
            if (isVertical) imgStyle = 'aspect-ratio: 9/16; object-fit: cover;';
            else if (isMovie) imgStyle = 'aspect-ratio: 2/3; object-fit: cover;';
            imgHTML = `<div class="card-media">
                <div class="card-badges">
                    ${item.pinned ? `<span class="badge pin-badge"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z"/></svg></span>` : ''}
                    ${(item.price) ? `<span class="badge price-badge">${item.price}</span>` : (getTypeIcon(item.type) ? `<span class="badge">${getTypeIcon(item.type)}</span>` : '')}
                </div>
                <img src="${thumb}" class="card-img" style="${imgStyle}" loading="lazy" />
                ${(isVideo && item.videoData) ? `<video class="hover-video" src="${item.videoData}" muted loop playsinline style="display:none; position:absolute; top:0; left:0; width:100%; height:100%; object-fit:cover; border-radius:inherit;"></video>` : ''}
            </div>`;
        }
    }

    if (isVideo && item.videoData) {
        card.addEventListener('mouseenter', () => { const v = card.querySelector('.hover-video'); if (v) { v.style.display = 'block'; v.play().catch(()=>{}); } });
        card.addEventListener('mouseleave', () => { const v = card.querySelector('.hover-video'); if (v) { v.style.display = 'none'; v.pause(); v.currentTime = 0; } });
    }

    let textHTML = '';
    if (isNote) {
        textHTML = `<div style="display:flex; justify-content:space-between; align-items:flex-start;"><h3 class="card-title">${item.title || 'Note'}</h3>${item.pinned ? `<span>★</span>` : ''}</div><div class="card-text-preview">${escapeHtml(item.content || '')}</div>`;
    } else if (isTodo) {
        const lines = (item.content || '').split('\n').slice(0, 5);
        textHTML = `<div style="display:flex; justify-content:space-between; align-items:flex-start;"><h3 class="card-title">${item.title || 'Todo'}</h3>${item.pinned ? `<span>★</span>` : ''}</div><div class="todo-preview">${lines.map(l => { const checked = l.trim().startsWith('[x]'); const text = l.replace('[x]', '').replace('[ ]', '').trim(); return text ? `<div class="todo-item ${checked ? 'done' : ''}"><span style="font-size:10px;">${checked ? '✓' : '○'}</span> <span>${escapeHtml(text)}</span></div>` : ''; }).join('')}</div>`;
    } else if (item.title && item.type !== 'image') {
        textHTML = `<div class="card-content" style="display:flex; justify-content:space-between; align-items:flex-start;"><h3 class="card-title">${escapeHtml(item.title)}</h3>${item.pinned ? `<span>★</span>` : ''}</div>`;
    }
    card.innerHTML = imgHTML + textHTML;
    grid.appendChild(card);
  });
}

function openDetail(item) {
  if (!detailModal) return;
  currentItem = item;
  detailModal.classList.remove('hidden');
  resetEditMode();
  const isTodo = item.type === 'todo'; const isNote = item.type === 'note'; const isVideo = item.type === 'video';
  const mediaContainer = document.getElementById('detail-media'); const textDisplay = document.getElementById('detail-text-content'); const titleDisplay = document.getElementById('detail-title');
  const modalContent = detailModal.querySelector('.modal-content'); const isShorts = item.url && item.url.includes('/shorts/'); const isVertical = isShorts || item.isVertical;
  if (modalContent) { modalContent.classList.remove('layout-row', 'layout-column'); modalContent.classList.add((isVideo && !isVertical) ? 'layout-column' : 'layout-row'); }
  titleDisplay.textContent = item.title || (isTodo ? 'TODO' : (isNote ? 'NOTE' : 'Untitled'));
  document.getElementById('detail-link').href = item.url || '#'; document.getElementById('detail-link').classList.toggle('d-none', !item.url || item.url === '#');
  document.getElementById('detail-type').textContent = (item.type || 'LINK').toUpperCase(); document.getElementById('detail-date').textContent = "Saved on " + new Date(item.date).toLocaleDateString();
  const pinBtn = document.getElementById('btn-pin-toggle'); if (pinBtn) { pinBtn.textContent = item.pinned ? 'Unpin' : 'Pin to Top'; pinBtn.classList.toggle('btn-black', item.pinned); }
  const priceEl = document.getElementById('detail-price'); if (priceEl) { priceEl.textContent = item.price; priceEl.classList.toggle('d-none', !item.price); }
  if (mediaContainer) {
      mediaContainer.innerHTML = ''; mediaContainer.classList.toggle('d-none', (isTodo || isNote) && !item.image);
      const vidId = getYouTubeId(item.url);
      if (vidId) {
          let thumb = item.image || `https://img.youtube.com/vi/${vidId}/maxresdefault.jpg`;
          mediaContainer.innerHTML = `<div class="yt-cover" style="width:100%; height:100%; background:url('${thumb}') center/cover; cursor:pointer; display:flex; align-items:center; justify-content:center; flex-direction:column; gap:12px;">
               <div style="background:rgba(0,0,0,0.8); width:64px; height:64px; border-radius:50%; display:flex; align-items:center; justify-content:center;"><svg width="24" height="24" viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z"/></svg></div>
               <a href="https://www.youtube.com/watch?v=${vidId}" target="_blank" class="action-btn" style="background:#f00; color:#fff; border-radius:20px; padding:8px 16px; text-decoration:none; font-size:12px;" onclick="event.stopPropagation()">Watch on YouTube</a>
          </div>`;
      } else if (item.videoData || item.image?.startsWith('data:video') || (item.url && item.url.match(/\.(mp4|webm|ogg)$/i))) {
          mediaContainer.innerHTML = `<video src="${item.videoData || item.image || item.url}" controls autoplay loop muted style="width:100%; max-height:100%; background:#000;"></video>`;
      } else if (item.image) { mediaContainer.innerHTML = `<img src="${item.image}" />`; }
  }
  if (textDisplay) { textDisplay.classList.toggle('d-none', !isTodo && !isNote); if (isTodo) renderInteractiveTodo(item.content || ''); else textDisplay.textContent = item.content || ''; }
}

function setupTrashBin() {
    if (!trashBin) return;
    trashBin.addEventListener('dragover', (e) => { e.preventDefault(); trashBin.classList.add('drag-over'); e.dataTransfer.dropEffect = 'move'; });
    trashBin.addEventListener('dragleave', () => { trashBin.classList.remove('drag-over'); });
    trashBin.addEventListener('drop', (e) => {
        e.preventDefault();
        trashBin.classList.remove('drag-over');
        const id = e.dataTransfer.getData('text/plain');
        if (id) {
            allItems = allItems.filter(i => i.id !== id);
            chrome.storage.local.set({ items: allItems }, () => loadItems());
        }
    });
}

function renderInteractiveTodo(content) {
    const textDisplay = document.getElementById('detail-text-content'); const lines = content.split('\n'); textDisplay.innerHTML = '';
    lines.forEach((line, index) => {
        const checked = line.trim().startsWith('[x]'); const text = line.replace('[x]', '').replace('[ ]', '').trim(); if (!text && !checked && line.trim() === "") return;
        const itemDiv = document.createElement('div'); itemDiv.className = `todo-item ${checked ? 'done' : ''}`;
        const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = checked; cb.onchange = () => toggleTodoItem(index);
        const span = document.createElement('span'); span.textContent = text || "(Empty item)";
        itemDiv.appendChild(cb); itemDiv.appendChild(span); textDisplay.appendChild(itemDiv);
    });
}

function toggleTodoItem(index) {
    const lines = currentItem.content.split('\n'); let line = lines[index];
    if (line.includes('[x]')) lines[index] = line.replace('[x]', '[ ]'); else if (line.includes('[ ]')) lines[index] = line.replace('[ ]', '[x]'); else lines[index] = '[x] ' + line;
    currentItem.content = lines.join('\n'); saveItemMutation(currentItem); renderInteractiveTodo(currentItem.content);
}

function saveItemMutation(updatedItem) {
    const index = allItems.findIndex(i => i.id === updatedItem.id);
    if (index !== -1) { allItems[index] = updatedItem; chrome.storage.local.set({ items: allItems }, () => loadItems()); }
}

function togglePin() { if (!currentItem) return; currentItem.pinned = !currentItem.pinned; saveItemMutation(currentItem); openDetail(currentItem); }

async function saveEdit() {
    const newTitle = document.getElementById('edit-title').value; const newType = document.getElementById('edit-type').value; const newUrl = document.getElementById('edit-url').value; const newPrice = document.getElementById('edit-price').value; const newContent = document.getElementById('edit-text-content').value; let newImage = document.getElementById('edit-image-url').value;
    const fileInput = document.getElementById('edit-image-file'); if (fileInput && fileInput.files[0]) { newImage = await new Promise(r => { const reader = new FileReader(); reader.onload = (e) => r(e.target.result); reader.readAsDataURL(fileInput.files[0]); }); }
    currentItem.title = newType === 'image' ? '' : newTitle; currentItem.type = newType; currentItem.url = newUrl; currentItem.price = (newType === 'product') ? newPrice : ''; currentItem.content = newContent; currentItem.image = newImage;
    saveItemMutation(currentItem); openDetail(currentItem);
}

function toggleEditMode(enable) {
   const viewEls = ['view-meta', 'detail-title', 'detail-price', 'view-actions', 'detail-text-content'];
   const editEls = ['edit-meta', 'edit-title', 'edit-actions', 'edit-image-group', 'edit-link-group'];
   const type = enable ? document.getElementById('edit-type').value : currentItem.type;
   if (type === 'product') editEls.push('edit-price-group');
   if (type === 'note' || type === 'todo') editEls.push('edit-text-content');
   if (enable) {
       document.getElementById('edit-title').value = currentItem.title || ''; document.getElementById('edit-type').value = currentItem.type || 'link'; document.getElementById('edit-url').value = currentItem.url || ''; document.getElementById('edit-price').value = currentItem.price || ''; document.getElementById('edit-text-content').value = currentItem.content || ''; document.getElementById('edit-image-url').value = currentItem.image || '';
       viewEls.forEach(id => { const el = document.getElementById(id); if (el) el.classList.add('d-none'); });
       editEls.forEach(id => { const el = document.getElementById(id); if (el) { if (id === 'edit-price-group' && currentItem.type !== 'product') return; if (id === 'edit-text-content' && currentItem.type !== 'note' && currentItem.type !== 'todo') return; el.classList.remove('d-none'); }});
   } else { resetEditMode(); }
}

function resetEditMode() {
    ['view-meta', 'detail-title', 'view-actions', 'detail-text-content'].forEach(id => { const el = document.getElementById(id); if (el) el.classList.remove('d-none'); });
    ['edit-meta', 'edit-title', 'edit-actions', 'edit-image-group', 'edit-link-group', 'edit-price-group', 'edit-text-content'].forEach(id => { const el = document.getElementById(id); if (el) el.classList.add('d-none'); });
}

function setupDragAndDrop() {
    const dropZone = document.getElementById('drop-zone'); if (!dropZone) return;
    window.addEventListener('dragover', (e) => { e.preventDefault(); if (!e.target.closest('.sidebar')) dropZone.classList.add('drag-over'); });
    window.addEventListener('dragleave', () => { dropZone.classList.remove('drag-over'); });
    window.addEventListener('drop', async (e) => {
        if (e.target.closest('.trash-bin')) return; // Trash bin handles its own drop
        e.preventDefault(); dropZone.classList.remove('drag-over');
        const dt = e.dataTransfer; let newItems = [];
        if (dt.files && dt.files.length > 0) {
            for (let file of dt.files) {
                const type = file.type.startsWith('video/') ? 'video' : (file.type.startsWith('image/') ? 'image' : null); if (!type) continue;
                let data = { type, title: file.name, date: new Date().toISOString(), id: (Date.now() + Math.random()).toString() };
                if (type === 'video') { const meta = await captureVideoMetadata(file); data.image = meta.thumbnail; data.isVertical = meta.isVertical; }
                const base64 = await new Promise(r => { const reader = new FileReader(); reader.onload = (ev) => r(ev.target.result); reader.readAsDataURL(file); });
                data[type === 'video' ? 'videoData' : 'image'] = base64; newItems.push(createNewItemObject(data));
            }
        } else {
            const url = dt.getData('URL') || dt.getData('text/uri-list'); const text = dt.getData('text/plain');
            if (url) {
                if (url.match(/\.(jpeg|jpg|gif|png|webp)$/i)) newItems.push(createNewItemObject({ type: 'image', image: url, url: url }));
                else if (url.match(/\.(mp4|webm|ogg)$/i)) newItems.push(createNewItemObject({ type: 'video', url: url }));
                else newItems.push(createNewItemObject({ type: 'link', url: url }));
            } else if (text && !text.includes('localmind-item-')) { newItems.push(createNewItemObject({ type: 'note', content: text })); }
        }
        if (newItems.length > 0) { allItems = [...allItems, ...newItems]; chrome.storage.local.set({ items: allItems }, () => loadItems()); }
    });
}

function createNewItemObject(data) {
    return { id: data.id || (Date.now() + Math.random()).toString(), title: data.type === 'image' ? '' : (data.title || ''), url: data.url || '#', type: data.type || 'link', image: data.image || '', videoData: data.videoData || '', isVertical: data.isVertical || false, content: data.content || '', price: data.price || '', date: data.date || new Date().toISOString(), pinned: false };
}

function setupEvents() {
    const searchInput = document.getElementById('search-input');
    if (searchInput) searchInput.addEventListener('input', (e) => { const term = e.target.value.toLowerCase(); render(allItems.filter(i => (i.title + (i.content||'')).toLowerCase().includes(term))); });
    document.getElementById('logo-refresh').onclick = loadItems;
    document.getElementById('close-detail').onclick = closeAllModals;
    document.getElementById('add-btn').onclick = () => addModal.classList.remove('hidden');
    document.getElementById('cancel-add').onclick = closeAllModals;
    document.getElementById('add-type').onchange = (e) => {
        const val = e.target.value;
        document.getElementById('group-url').classList.toggle('d-none', val === 'note' || val === 'todo' || val === 'image' || val === 'video');
        document.getElementById('group-file').classList.toggle('d-none', val !== 'image');
        document.getElementById('group-video-file').classList.toggle('d-none', val !== 'video');
        document.getElementById('group-text').classList.toggle('d-none', val !== 'note' && val !== 'todo');
        document.getElementById('group-price').classList.toggle('d-none', val !== 'product');
    };
    document.getElementById('confirm-add').onclick = async () => {
        const btn = document.getElementById('confirm-add'); btn.textContent = "Saving..."; btn.disabled = true;
        const type = document.getElementById('add-type').value; const url = document.getElementById('add-url').value; const title = document.getElementById('add-title').value; const content = document.getElementById('add-text').value; const price = document.getElementById('add-price').value;
        let image = url; let videoData = ''; let isVertical = false;
        if (type === 'image') { const f = document.getElementById('add-file').files[0]; if (f) image = await new Promise(r => { const rd = new FileReader(); rd.onload = (e) => r(e.target.result); rd.readAsDataURL(f); }); }
        else if (type === 'video') { const f = document.getElementById('add-video-file').files[0]; if (f) { const meta = await captureVideoMetadata(f); image = meta.thumbnail; isVertical = meta.isVertical; videoData = await new Promise(r => { const rd = new FileReader(); rd.onload = (e) => r(e.target.result); rd.readAsDataURL(f); }); } }
        allItems.push(createNewItemObject({ type, title, url, content, price, image, videoData, isVertical }));
        chrome.storage.local.set({ items: allItems }, () => { btn.textContent = "Add"; btn.disabled = false; closeAllModals(); loadItems(); });
    };
    document.getElementById('filter-btn').onclick = (e) => { e.stopPropagation(); filterMenu.classList.toggle('hidden'); };
    document.querySelectorAll('.filter-opt').forEach(opt => { opt.onclick = () => { document.querySelectorAll('.filter-opt').forEach(o => o.classList.remove('active')); opt.classList.add('active'); if (filterMenu) filterMenu.classList.add('hidden'); render(opt.dataset.type === 'all' ? allItems.slice() : allItems.filter(i => i.type === opt.dataset.type)); }; });
    document.getElementById('export-btn').onclick = () => { const blob = new Blob([JSON.stringify(allItems)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `localmind-backup-${new Date().toISOString().split('T')[0]}.json`; link.click(); URL.revokeObjectURL(url); };
    document.getElementById('import-btn').onclick = () => document.getElementById('import-input').click();
    document.getElementById('import-input').onchange = (e) => { const file = e.target.files[0]; if (!file) return; const reader = new FileReader(); reader.onload = (ev) => { try { const items = JSON.parse(ev.target.result); if (Array.isArray(items) && confirm(`Restore ${items.length} items?`)) { chrome.storage.local.set({ items }, () => loadItems()); } } catch (err) { alert("Invalid file"); } }; reader.readAsText(file); };
    document.getElementById('btn-edit-mode').onclick = () => toggleEditMode(true);
    document.getElementById('btn-cancel-edit').onclick = () => toggleEditMode(false);
    document.getElementById('btn-save-edit').onclick = saveEdit;
    document.getElementById('btn-pin-toggle').onclick = togglePin;
    document.getElementById('btn-delete-ask').onclick = () => { deleteId = currentItem.id; if (detailModal) detailModal.classList.add('hidden'); deleteModal.classList.remove('hidden'); };
    document.getElementById('cancel-delete').onclick = closeAllModals;
    document.getElementById('confirm-delete').onclick = () => { if (deleteId) { allItems = allItems.filter(i => i.id !== deleteId); chrome.storage.local.set({ items: allItems }, () => { closeAllModals(); loadItems(); }); } };
    window.addEventListener('click', (e) => { if (e.target.classList.contains('modal-overlay')) closeAllModals(); });
}

function getTypeIcon(type) {
    const icons = { movie: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18M17 3v18M3 7h4M3 12h18M3 17h4M17 12h4M17 17h4M17 7h4"/></svg>', video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>', book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>', article: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>', image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>', note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L15.5 2z"/><path d="M15 2v6h5"/><path d="M8 18h8"/><path d="M8 14h8"/><path d="M8 10h3"/></svg>', todo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="m9 12 2 2 4-4"/></svg>', music: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>' };
    return icons[type] || '';
}
function getYouTubeId(url) { if(!url || typeof url !== 'string') return null; const m = url.match(/^.*(youtu.be\/|v\/|u\/\w\/|embed\/|shorts\/|watch\?v=|&v=)([^#&?]*).*$/); return (m && m[2].length >= 11) ? m[2] : null; }
function getHostname(url) { try { return new URL(url).hostname.replace('www.', ''); } catch(e) { return "LINK"; } }
function escapeHtml(text) { if (!text) return ""; return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
