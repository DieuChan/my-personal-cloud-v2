(async () => {
  if (!PC.shell()) return;
  const { sb, $, esc, url, toast, fmtSize, fmtDate } = PC, app = $('#app');
  if (!await PC.isAdmin()) { $('#denied').hidden = false; return; }
  app.hidden = false; let albums = [], photos = [], tags = [];
  const chk = r => { if (r.error) throw r.error; };
  const tagNames = p => (p.photo_tags || []).map(x => x.tags?.name).filter(Boolean);
  async function load() {
    try {
      const [a, p, t] = await Promise.all([
        sb.from('albums').select('*').order('created_at', { ascending: false }),
        sb.from('photos').select('*, photo_tags(tags(name))').order('created_at', { ascending: false }).limit(500),
        sb.from('tags').select('*, photo_tags(count)').order('name')]);
      [a, p, t].forEach(chk); albums = a.data; photos = p.data; tags = t.data; render();
    } catch (e) { toast(PC.errMsg(e), 'err'); }
  }
  const run = async (fn, ok) => { try { await fn(); if (ok) toast(ok); await load(); } catch (e) { toast(PC.errMsg(e), 'err'); } };
  function render() {
    const used = photos.reduce((s, p) => s + (p.size_bytes || 0), 0);
    $('#stats').innerHTML = [['Ảnh', photos.length], ['Album', albums.length], ['Tags', tags.length], ['Dung lượng ảnh', fmtSize(used)]].map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join('');
    const cur = $('#uAlbum').value, opts = '<option value="">Không thuộc album</option>' + albums.map(a => `<option value="${a.id}">${esc(a.title)}</option>`).join('');
    $('#uAlbum').innerHTML = opts; $('#uAlbum').value = cur; $('#eAlbum').innerHTML = opts;
    $('#photoRows').innerHTML = photos.length ? photos.map(p => `<tr><td><img src="${url(p.storage_path)}" alt="" loading="lazy"></td><td><b>${esc(p.title)}</b><br><small>${fmtDate(p.created_at)} · ${fmtSize(p.size_bytes)}</small></td><td>${esc(albums.find(a => a.id === p.album_id)?.title || '—')}</td><td>${esc(tagNames(p).join(', '))}</td><td>${p.is_public ? 'Công khai' : 'Riêng tư'}${p.is_featured ? ' ★' : ''}</td><td class="act"><button class="btn sm" data-a="edit" data-id="${p.id}">Sửa</button> ${p.album_id ? `<button class="btn sm" data-a="cover" data-id="${p.id}">Đặt làm bìa</button> ` : ''}<button class="btn sm danger" data-a="del" data-id="${p.id}">Xóa</button></td></tr>`).join('') : '<tr><td colspan="6" class="empty">Chưa có ảnh. Hãy tải ảnh lên ở phía trên.</td></tr>';
    $('#albumList').innerHTML = albums.map(a => `<li><span><b>${esc(a.title)}</b> <small>${photos.filter(p => p.album_id === a.id).length} ảnh</small></span><span><button class="btn sm" data-a="aedit" data-id="${a.id}">Sửa</button> <button class="btn sm danger" data-a="adel" data-id="${a.id}">Xóa</button></span></li>`).join('') || '<li class="empty">Chưa có album.</li>';
    $('#tagList').innerHTML = tags.map(t => `<li><span>#${esc(t.name)} <small>${t.photo_tags?.[0]?.count || 0} ảnh</small></span><button class="btn sm danger" data-a="tdel" data-id="${t.id}">Xóa</button></li>`).join('') || '<li class="empty">Chưa có tag. Thêm tags khi tải ảnh lên hoặc sửa ảnh.</li>';
  }
  function openEdit(p) {
    $('#eId').value = p.id; $('#eTitle').value = p.title; $('#eDesc').value = p.description || '';
    $('#eAlbum').value = p.album_id || ''; $('#eTags').value = tagNames(p).join(', ');
    $('#ePublic').checked = p.is_public; $('#eFeat').checked = p.is_featured; $('#editDlg').showModal();
  }
  app.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const id = b.dataset.id, p = photos.find(x => x.id === id), al = albums.find(x => x.id === id);
    switch (b.dataset.a) {
      case 'edit': openEdit(p); break;
      case 'cover': run(async () => chk(await sb.from('albums').update({ cover_photo_id: p.id }).eq('id', p.album_id)), 'Đã đặt ảnh bìa album'); break;
      case 'del': if (confirm(`Xóa vĩnh viễn ảnh "${p.title}"?`)) run(async () => { chk(await sb.from('photos').delete().eq('id', id)); chk(await sb.storage.from(PC.C.BUCKET).remove([p.storage_path])); }, 'Đã xóa ảnh'); break;
      case 'aedit': { const t = prompt('Tên album', al.title); if (t?.trim()) { const d = prompt('Mô tả album', al.description || ''); run(async () => chk(await sb.from('albums').update({ title: t.trim(), description: d || null }).eq('id', id)), 'Đã cập nhật album'); } break; }
      case 'adel': if (confirm('Xóa album này? Ảnh bên trong vẫn được giữ lại.')) run(async () => chk(await sb.from('albums').delete().eq('id', id)), 'Đã xóa album'); break;
      case 'tdel': if (confirm('Xóa tag này khỏi tất cả ảnh?')) run(async () => chk(await sb.from('tags').delete().eq('id', id)), 'Đã xóa tag'); break;
    }
  });
  $('#editForm').addEventListener('submit', e => {
    e.preventDefault();
    run(async () => {
      const id = $('#eId').value;
      chk(await sb.from('photos').update({ title: $('#eTitle').value.trim() || 'Không tên', description: $('#eDesc').value.trim() || null, album_id: $('#eAlbum').value || null, is_public: $('#ePublic').checked, is_featured: $('#eFeat').checked }).eq('id', id));
      await PC.setTags(id, $('#eTags').value.split(',')); $('#editDlg').close();
    }, 'Đã lưu thay đổi');
  });
  $('#eCancel').onclick = () => $('#editDlg').close();
  $('#albumForm').addEventListener('submit', e => {
    e.preventDefault(); const f = e.target;
    run(async () => { chk(await sb.from('albums').insert({ title: f.elements.aTitle.value.trim(), description: f.elements.aDesc.value.trim() || null })); f.reset(); }, 'Đã tạo album');
  });
  $('#logout').onclick = async () => { await sb.auth.signOut(); location.href = 'login.html'; };
  PC.initUpload(load); load();
})();
