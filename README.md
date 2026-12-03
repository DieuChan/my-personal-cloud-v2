# My Personal Cloud

Website lưu trữ và chia sẻ ảnh cá nhân: HTML/CSS/JS thuần + Supabase (Auth, PostgreSQL, Storage), triển khai trên GitHub Pages.

## 1. Cấu trúc
`index.html` (trang chủ) · `gallery.html` (masonry, tìm kiếm, lọc, cuộn vô hạn) · `albums.html` · `photo.html` (xem ảnh) · `login.html` · `admin.html` · `css/main.css` · `js/*.js` · `database/schema.sql`

## 2. Tạo Supabase Project
Vào https://supabase.com, tạo project mới, đợi khởi tạo xong.

## 3. Chạy SQL
Supabase > **SQL Editor** > New query > dán toàn bộ `database/schema.sql` > Run. File tạo bảng, RLS, bucket `photos` và Storage policies.

## 4. Tạo tài khoản admin
1. **Authentication > Users > Add user**: nhập email + mật khẩu (tick Auto Confirm).
2. SQL Editor, chạy (thay email của bạn):
   `update public.profiles set is_admin = true where email = 'ban@example.com';`
3. **Authentication > Sign In / Providers**: tắt *Allow new users to sign up* để không ai tự đăng ký.

## 5. Cấu hình API
Mở `js/config.js`, điền `SUPABASE_URL` và `SUPABASE_ANON_KEY` (Project Settings > API, key **anon public**). Không dùng `service_role` key ở frontend.

## 6. Chạy trên máy
```
cd my-personal-cloud
python3 -m http.server 8000
```
Mở http://localhost:8000 (đừng mở file trực tiếp bằng `file://`).

## 7. Đưa lên GitHub
```
git init && git add . && git commit -m "My Personal Cloud"
git branch -M main
git remote add origin https://github.com/<user>/<repo>.git
git push -u origin main
```
Anon key được phép công khai vì quyền được bảo vệ bởi RLS.

## 8. Deploy GitHub Pages
Repo > **Settings > Pages** > Source: *Deploy from a branch* > `main` / `/ (root)` > Save. Sau ít phút site có tại `https://<user>.github.io/<repo>/`.
Nếu dùng Auth redirect: Supabase > Authentication > URL Configuration, thêm URL trên vào Site URL.

## 9. Kiểm tra bảo mật
- Chưa đăng nhập, mở Console chạy một lệnh insert/delete vào `photos` hoặc upload vào bucket: phải bị từ chối.
- Đăng nhập tài khoản không có `is_admin`: `login.html` phải từ chối.
- Ảnh đặt "Riêng tư" không xuất hiện trong gallery với khách (lưu ý: file nằm trong bucket công khai, ai biết chính xác URL vẫn xem được).
- Kiểm tra repo không chứa `service_role` key.

## Ghi chú
- Dung lượng hiển thị là tổng `size_bytes` của các ảnh đã tải lên (đáng tin cậy, nhưng không gồm dung lượng khác trong bucket).
- Ảnh được tải bản gốc (ảnh biến đổi kích thước của Supabase cần gói Pro).
- Link chia sẻ dạng `photo.html?id=...`; GitHub Pages là site tĩnh nên xem trước (Open Graph) trên mạng xã hội chỉ hiển thị thông tin chung.
