(async () => {
  if (!PC.shell()) return; const f = PC.$('#featured');
  PC.loadAlbums(PC.$('#albumGrid'), 3);
  const get = feat => { let q = PC.sb.from('photos').select('*').eq('is_public', true).order('created_at', { ascending: false }).limit(8); return feat ? q.eq('is_featured', true) : q; };
  try {
    let r = await get(true); if (r.error) throw r.error;
    if (!r.data.length) { r = await get(false); if (r.error) throw r.error; }
    f.innerHTML = r.data.length ? PC.cards(r.data) : '<div class="empty">Chưa có ảnh nào được công khai.</div>';
  } catch (e) { PC.state(f, PC.esc(PC.errMsg(e)), 'empty err'); }
})();
