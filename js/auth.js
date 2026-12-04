(() => {
  const form = PC.$('#loginForm'); if (!PC.shell() || !form) return;
  form.addEventListener('submit', async e => {
    e.preventDefault(); const btn = form.querySelector('button'); btn.disabled = true;
    const { error } = await PC.sb.auth.signInWithPassword({ email: form.elements.email.value.trim(), password: form.elements.password.value });
    if (error) { PC.toast('Đăng nhập thất bại: ' + PC.errMsg(error), 'err'); btn.disabled = false; return; }
    if (!await PC.isAdmin()) { await PC.sb.auth.signOut(); if (!PC.profileError) PC.toast('Tài khoản này không có quyền quản trị.', 'err'); btn.disabled = false; return; }
    location.href = 'admin.html';
  });
})();