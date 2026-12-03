(() => {
  const { sb, $, C, toast, fmtSize } = PC, OK = ['jpg', 'jpeg', 'png', 'webp'], MIME = ['image/jpeg', 'image/png', 'image/webp'];
  PC.setTags = async (photoId, raw) => {
    const names = [...new Set(raw.map(n => n.trim().toLowerCase()).filter(Boolean))];
    let r = await sb.from('photo_tags').delete().eq('photo_id', photoId); if (r.error) throw r.error;
    if (!names.length) return;
    const t = await sb.from('tags').upsert(names.map(name => ({ name })), { onConflict: 'name' }).select(); if (t.error) throw t.error;
    r = await sb.from('photo_tags').insert(t.data.map(x => ({ photo_id: photoId, tag_id: x.id }))); if (r.error) throw r.error;
  };
  PC.initUpload = onDone => {
    let items = []; const list = $('#queue'), input = $('#files'), drop = $('#drop');
    const dims = f => new Promise(r => { const i = new Image(), u = URL.createObjectURL(f); i.onload = () => r({ w: i.naturalWidth, h: i.naturalHeight, u }); i.onerror = () => r({ w: 0, h: 0, u }); i.src = u; });
    const draw = () => { list.innerHTML = items.map(it => `<li><img src="${it.u}" alt=""><div><b>${PC.esc(it.f.name)}</b> <small>${fmtSize(it.f.size)}</small><div class="bar"><i id="b-${it.id}"></i></div><small id="s-${it.id}">Sẵn sàng</small></div><button type="button" class="btn sm danger" data-x="${it.id}">Hủy</button></li>`).join(''); };
    async function add(files) {
      for (const f of files) {
        const ext = f.name.split('.').pop().toLowerCase();
        if (!OK.includes(ext) || !MIME.includes(f.type)) { toast(`${f.name}: chỉ hỗ trợ JPG, JPEG, PNG, WebP`, 'err'); continue; }
        if (f.size > C.MAX_FILE_MB * 1048576) { toast(`${f.name}: lớn hơn ${C.MAX_FILE_MB} MB`, 'err'); continue; }
        items.push({ f, id: crypto.randomUUID(), ext: ext === 'jpeg' ? 'jpg' : ext, ...await dims(f) });
      }
      draw();
    }
    input.onchange = () => { add([...input.files]); input.value = ''; };
    ['dragover', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop') add([...e.dataTransfer.files]); }));
    list.addEventListener('click', e => {
      const id = e.target.dataset.x; if (!id) return; const it = items.find(x => x.id === id);
      if (it.xhr && it.busy) it.xhr.abort(); else { items = items.filter(x => x !== it); draw(); }
    });
    const send = (it, token) => new Promise((res, rej) => {
      const x = new XMLHttpRequest(); it.xhr = x;
      x.open('POST', `${C.SUPABASE_URL}/storage/v1/object/${C.BUCKET}/${it.path}`);
      x.setRequestHeader('Authorization', 'Bearer ' + token); x.setRequestHeader('apikey', C.SUPABASE_ANON_KEY); x.setRequestHeader('Content-Type', it.f.type);
      x.upload.onprogress = e => { if (e.lengthComputable) $('#b-' + it.id).style.width = (e.loaded / e.total * 100) + '%'; };
      x.onload = () => x.status < 300 ? res() : rej(new Error(`Lỗi ${x.status}: ${x.responseText.slice(0, 120)}`));
      x.onerror = () => rej(new Error('Lỗi mạng khi tải lên')); x.onabort = () => rej(new Error('Đã hủy tải lên'));
      x.send(it.f);
    });
    $('#uGo').onclick = async () => {
      if (!items.length) return toast('Chưa chọn ảnh nào', 'err');
      const { data: { session } } = await sb.auth.getSession(); if (!session) return toast('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.', 'err');
      const album = $('#uAlbum').value || null, tags = $('#uTags').value.split(','); let n = 0; $('#uGo').disabled = true;
      for (const it of [...items]) {
        const st = $('#s-' + it.id); st.textContent = 'Đang tải lên…'; it.busy = true;
        it.path = `${session.user.id}/${new Date().getFullYear()}/${it.id}.${it.ext}`;
        try {
          await send(it, session.access_token);
          const { data, error } = await sb.from('photos').insert({ title: it.f.name.replace(/\.[^.]+$/, ''), storage_path: it.path, size_bytes: it.f.size, mime_type: it.f.type, width: it.w || null, height: it.h || null, album_id: album }).select('id').single();
          if (error) { await sb.storage.from(C.BUCKET).remove([it.path]); throw error; }
          if (tags.some(t => t.trim())) { try { await PC.setTags(data.id, tags); } catch (e) { toast('Lưu tags lỗi: ' + e.message, 'err'); } }
          st.textContent = '✓ Hoàn tất'; items = items.filter(x => x !== it); n++;
        } catch (e) { st.textContent = '✗ ' + e.message; toast(`${it.f.name}: ${e.message}`, 'err'); }
        it.busy = false;
      }
      $('#uGo').disabled = false; if (n) { toast(`Đã tải lên ${n} ảnh`); onDone(); }
    };
  };
})();
