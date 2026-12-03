(async () => {
  if (!PC.shell()) return;
  const { sb, $, esc } = PC, box = $('#viewer'), sp = new URLSearchParams(location.search);
  const id = sp.get('id'), album = sp.get('album');
  if (!id) return PC.state(box, 'Thiếu mã ảnh. <a href="gallery.html">Về thư viện</a>');
  try {
    const { data: p, error } = await sb.from('photos').select('*, albums!photos_album_id_fkey(title), photo_tags(tags(id,name))').eq('id', id).eq('is_public', true).maybeSingle();
    if (error) throw error;
    if (!p) return PC.state(box, 'Không tìm thấy ảnh, hoặc ảnh không được công khai. <a href="gallery.html">Về thư viện</a>');
    document.title = p.title + ' – My Personal Cloud';
    const nb = async prev => {
      let q = sb.from('photos').select('id').eq('is_public', true).order('created_at', { ascending: prev }).limit(1);
      q = prev ? q.gt('created_at', p.created_at) : q.lt('created_at', p.created_at);
      if (album) q = q.eq('album_id', album);
      const { data } = await q; return data?.[0]?.id;
    };
    const [pv, nx] = await Promise.all([nb(true), nb(false)]);
    const link = i => `photo.html?id=${i}${album ? '&album=' + album : ''}`;
    const tags = (p.photo_tags || []).map(x => x.tags).filter(Boolean);
    box.innerHTML = `<img id="img" src="${PC.url(p.storage_path)}" alt="${esc(p.title)}">
      <div class="vnav">${pv ? `<a class="btn ghost sm" href="${link(pv)}">← Ảnh trước</a>` : '<span></span>'}
      <span><button class="btn ghost sm" id="fs">Toàn màn hình</button> <button class="btn sm" id="sh">Chia sẻ</button></span>
      ${nx ? `<a class="btn ghost sm" href="${link(nx)}">Ảnh tiếp →</a>` : '<span></span>'}</div>
      <h1>${esc(p.title)}</h1>${p.description ? `<p>${esc(p.description)}</p>` : ''}
      <p class="mu">Tải lên ngày ${PC.fmtDate(p.created_at)}${p.albums ? ` · Album: <a href="gallery.html?album=${p.album_id}">${esc(p.albums.title)}</a>` : ''}</p>
      <div class="tags">${tags.map(t => `<a class="tag" href="gallery.html?tag=${t.id}">#${esc(t.name)}</a>`).join('')}</div>`;
    const fs = () => $('#img').requestFullscreen?.().catch(() => PC.toast('Trình duyệt không hỗ trợ toàn màn hình', 'err'));
    $('#fs').onclick = fs; $('#img').onclick = fs;
    $('#sh').onclick = async () => {
      const u = location.origin + location.pathname + '?id=' + id;
      try { navigator.share ? await navigator.share({ title: p.title, url: u }) : (await navigator.clipboard.writeText(u), PC.toast('Đã sao chép liên kết ảnh')); } catch (e) {}
    };
    addEventListener('keydown', e => { if (e.key === 'ArrowLeft' && pv) location.href = link(pv); if (e.key === 'ArrowRight' && nx) location.href = link(nx); });
  } catch (e) { PC.state(box, esc(PC.errMsg(e)), 'empty err'); }
})();
