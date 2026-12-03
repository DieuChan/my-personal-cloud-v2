(async () => {
  if (!PC.shell()) return;
  const { sb, $, state, esc } = PC, grid = $('#grid'), msg = $('#msg'), P = 24;
  let page = 0, done = false, busy = false;
  const sp = new URLSearchParams(location.search);
  const [a, t] = await Promise.all([sb.from('albums').select('id,title').order('title'), sb.from('tags').select('id,name').order('name')]);
  $('#fAlbum').insertAdjacentHTML('beforeend', (a.data || []).map(x => `<option value="${x.id}">${esc(x.title)}</option>`).join(''));
  $('#fTag').insertAdjacentHTML('beforeend', (t.data || []).map(x => `<option value="${x.id}">#${esc(x.name)}</option>`).join(''));
  $('#fAlbum').value = sp.get('album') || ''; $('#fTag').value = sp.get('tag') || ''; $('#fQ').value = sp.get('q') || '';
  async function load(reset) {
    if (busy || (done && !reset)) return; busy = true;
    if (reset) { page = 0; done = false; grid.innerHTML = ''; state(msg, 'Đang tải ảnh…', 'loading'); }
    const album = $('#fAlbum').value, tag = $('#fTag').value, asc = $('#fSort').value === 'asc';
    const term = $('#fQ').value.replace(/[%,()*]/g, ' ').trim();
    try {
      let q = sb.from('photos').select(tag ? '*, photo_tags!inner(tag_id)' : '*').eq('is_public', true)
        .order('created_at', { ascending: asc }).range(page * P, page * P + P - 1);
      if (album) q = q.eq('album_id', album);
      if (tag) q = q.eq('photo_tags.tag_id', tag);
      if (term) q = q.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
      const { data, error } = await q; if (error) throw error;
      grid.insertAdjacentHTML('beforeend', PC.cards(data)); page++; if (data.length < P) done = true;
      msg.innerHTML = grid.children.length ? '' : '<div class="empty">Không tìm thấy ảnh phù hợp.</div>';
    } catch (e) { state(msg, esc(PC.errMsg(e)) + ' <button class="btn sm" id="retry">Thử lại</button>', 'empty err'); $('#retry').onclick = () => load(true); }
    busy = false;
    if (!done && $('#sentinel').getBoundingClientRect().top < innerHeight + 600) setTimeout(() => load(), 50);
  }
  const apply = () => {
    const p = new URLSearchParams();
    [['album', '#fAlbum'], ['tag', '#fTag'], ['q', '#fQ']].forEach(([k, s]) => $(s).value && p.set(k, $(s).value));
    history.replaceState(null, '', p.toString() ? '?' + p : location.pathname); load(true);
  };
  let timer; $('#fQ').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(apply, 350); });
  ['#fAlbum', '#fTag', '#fSort'].forEach(s => $(s).addEventListener('change', apply));
  $('#shareBtn').onclick = async () => {
    try { navigator.share ? await navigator.share({ title: 'My Personal Cloud', url: location.href }) : (await navigator.clipboard.writeText(location.href), PC.toast('Đã sao chép liên kết')); } catch (e) {}
  };
  new IntersectionObserver(en => en[0].isIntersecting && load(), { rootMargin: '600px' }).observe($('#sentinel'));
  load(true);
})();
