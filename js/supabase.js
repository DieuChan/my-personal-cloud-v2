(() => {
const C = window.APP_CONFIG || {};
const ok = C.SUPABASE_URL && C.SUPABASE_ANON_KEY && !/YOUR-/.test(C.SUPABASE_URL + C.SUPABASE_ANON_KEY);
const sb = ok ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY) : null;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const url = p => sb.storage.from(C.BUCKET).getPublicUrl(p).data.publicUrl;
const fmtDate = d => new Date(d).toLocaleDateString('vi-VN');
const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const errMsg = e => navigator.onLine ? (e?.message || 'Đã có lỗi xảy ra') : 'Mất kết nối mạng. Kiểm tra internet rồi thử lại.';
const state = (el, msg, cls = 'empty') => { el.innerHTML = `<div class="${cls}">${msg}</div>`; };
function toast(msg, type = 'ok') {
  const t = document.createElement('div'); t.className = 'toast ' + type; t.textContent = msg;
  $('#toasts').append(t); setTimeout(() => t.remove(), 4500);
}
async function isAdmin() {
  const { data: { session } } = await sb.auth.getSession(); if (!session) return false;
  const { data, error } = await sb.from('profiles').select('is_admin').eq('id', session.user.id).maybeSingle();
  PC.profileError = error || null;
  if (error) { toast('Không đọc được hồ sơ quản trị: ' + error.message, 'err'); return false; }
  return !!data?.is_admin;
}
function shell() {
  const here = location.pathname.split('/').pop() || 'index.html';
  const nav = [['index.html','Trang chủ'],['gallery.html','Thư viện'],['albums.html','Album']]
    .map(([h, t]) => `<a href="${h}" class="${h === here ? 'on' : ''}">${t}</a>`).join('');
  document.body.insertAdjacentHTML('afterbegin', `<header class="hdr"><a class="logo" href="index.html">☁️ My Personal Cloud</a><nav>${nav}</nav><button id="themeBtn" class="btn ghost sm" title="Đổi giao diện sáng/tối" aria-label="Đổi giao diện">🌓</button><a id="authLink" class="btn sm" href="login.html">Đăng nhập</a></header>`);
  document.body.insertAdjacentHTML('beforeend', `<footer class="ftr">© ${new Date().getFullYear()} My Personal Cloud</footer><div id="toasts"></div>`);
  $('#themeBtn').onclick = () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t; try { localStorage.setItem('theme', t); } catch (e) {}
  };
  if (!sb) { $('main')?.insertAdjacentHTML('afterbegin', '<div class="empty err">Chưa cấu hình Supabase. Điền js/config.js theo hướng dẫn trong README.</div>'); return false; }
  sb.auth.getSession().then(({ data: { session } }) => { if (session) { const a = $('#authLink'); a.textContent = 'Quản trị'; a.href = 'admin.html'; } });
  return true;
}
const cards = list => list.map(p => `<a class="card" href="photo.html?id=${p.id}"><img loading="lazy" decoding="async" src="${url(p.storage_path)}" ${p.width ? `width="${p.width}" height="${p.height}"` : ''} alt="${esc(p.title)}"><span class="cap">${esc(p.title)}</span></a>`).join('');
async function loadAlbums(el, limit) {
  state(el, 'Đang tải album…', 'loading');
  try {
    let q = sb.from('albums').select('*').order('created_at', { ascending: false }); if (limit) q = q.limit(limit);
    const { data: albums, error } = await q; if (error) throw error;
    if (!albums.length) return state(el, 'Chưa có album nào.');
    const { data: ph, error: e2 } = await sb.from('photos').select('id,storage_path,album_id').eq('is_public', true).in('album_id', albums.map(a => a.id)).order('created_at', { ascending: false });
    if (e2) throw e2;
    el.innerHTML = albums.map(a => {
      const ps = ph.filter(p => p.album_id === a.id), cv = ps.find(p => p.id === a.cover_photo_id) || ps[0];
      return `<a class="album" href="gallery.html?album=${a.id}"><div class="cover">${cv ? `<img loading="lazy" src="${url(cv.storage_path)}" alt="">` : '<span>Album trống</span>'}</div><h3>${esc(a.title)}</h3><p>${ps.length} ảnh · tạo ngày ${fmtDate(a.created_at)}</p></a>`;
    }).join('');
  } catch (e) { state(el, esc(errMsg(e)), 'empty err'); }
}
window.PC = { C, sb, $, esc, url, fmtDate, fmtSize, errMsg, state, toast, isAdmin, shell, cards, loadAlbums };
})();