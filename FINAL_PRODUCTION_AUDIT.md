# FINAL_PRODUCTION_AUDIT — MUST FIX Implementation Update

This report is in the isolated `release/react-pages` worktree. The main worktree was not modified. The existing production audit remains there unchanged.

> **Latest update:** this section records the current frontend implementation and validation. Earlier audit findings below describe the source as it existed at the time and are superseded where this update marks an item resolved locally.

## Latest SHOULD FIX implementation

### Results

| Area | Status | Current behavior and remaining limit |
|---|---|---|
| Upload completion and tags | RESOLVED LOCALLY | Tag failures now fail the queue job; the UI no longer replaces that failure with a success notice. Each job retains its generated object path, metadata intent and tag names, so retry saves metadata/tags without uploading the object again. Metadata lookup by the exact generated path makes insert retries idempotent. |
| Uncertain upload result | RESOLVED LOCALLY | XHR network failures are marked as uncertain and checked through Storage `exists`. If existence cannot be confirmed, the job is held for retry and cannot be discarded or finalized. |
| Upload cancellation | IMPROVED LOCALLY | Active XHR aborts; queued work is skipped; cancellation cleanup is retried before a failed item can be removed; metadata is not written after accepted cancellation. The finalizing boundary remains non-cancellable. Real Storage cleanup permissions remain unverified. |
| Tag replacement | RESOLVED LOCALLY WITH PARTIAL-FAILURE RECOVERY | Desired `photo_tags` links are upserted before stale links are deleted. If adding links fails, old links remain. If stale-link deletion fails, both sets may remain; the Admin reports that tag state is unconfirmed and a retry reconciles it. This is not a database transaction. |
| Photo edit metadata/tags | RESOLVED LOCALLY WITH PARTIAL-STATE NOTICE | Photo fields may persist before tag synchronization. The editor reports this explicitly, stays available for retry, and refreshes the displayed data; no all-or-nothing transaction is claimed. |
| Photo deletion | RESOLVED LOCALLY WITH RECOVERY LIMIT | Metadata is deleted first to avoid losing an image when Storage removal fails. A typed partial-failure is surfaced, the Admin reloads the photo list, and an in-session retry can remove that exact object path. If the Admin leaves before retry succeeds, manual orphan reconciliation is still required. |
| Lightbox signing and refresh | RESOLVED LOCALLY | The hook signs only the selected image, then signs each requested navigation target; it does not sign the entire loaded gallery. Refresh targets only the active image before the 300-second URL expires. Failed signing closes the viewer, displays an error and offers a deliberate retry; stale requests and timers are guarded/cleaned up. |
| Photo image retry | RESOLVED LOCALLY | A failed image gets one automatic signed-URL refresh, then a visible retry button; it cannot loop indefinitely on successive broken URLs. No public-URL fallback is used. |
| Admin full-size preview | IMPLEMENTED LOCALLY | Admin rows open the shared signed-URL Lightbox, including rows marked hidden from the public application. This depends on the live Admin/Storage permissions and is not proof of private-bucket access. |
| Upload visibility | CLARIFIED; OWNER DECISION REQUIRED | The form explicitly sends `is_public`, preserves the existing `true` default, and labels “hidden” as hidden only from app pages while the Storage bucket remains public. No claim is made that such an object is confidential. |
| Storage privacy | NOT RESOLVED | No bucket or policy was changed. The `photos` bucket is still public, so direct object URLs may bypass the metadata visibility flag. |

### Changed files

- `react-app/src/pages/AdminPage.jsx`
- `react-app/src/pages/PhotoPage.jsx`
- `react-app/src/components/PhotoGallery.jsx`
- `react-app/src/components/PhotoImage.js`
- `react-app/src/components/PhotoImage.test.js`
- `react-app/src/lib/admin-data.js`
- `react-app/src/lib/admin-data.test.js`
- `react-app/src/lib/storage.js`
- `react-app/src/lib/storage.test.js`
- `react-app/src/lib/upload.js`
- `react-app/src/lib/upload.test.js`
- `react-app/src/lib/upload-queue.js`
- `react-app/src/lib/upload-queue.test.js`
- `react-app/src/lib/usePhotoLightbox.js`
- This audit document.

No legacy files, SQL/schema, Supabase settings, `.github/`, `README.md`, or `.gitignore` were edited in this implementation.

### Latest local validation

| Command | Result |
|---|---|
| `npm run lint` | PASS, no lint errors or warnings. |
| `npm test` | PASS: 67 passed, 0 failed, 0 cancelled, 0 skipped. |
| `npm run build` | PASS: Vite production build. |
| `npx astryx doctor --built dist` | 24 pass, 0 fail, 1 warning, 12 info. Warning: `cli-on-path` reports that the first `astryx` on PATH is not this project’s CLI. Doctor also reports source-prop checking unavailable because TypeScript is not installed; no tooling was added. |

The test suite uses mocked Supabase clients and fake data. No production or staging Supabase access, database/Storage write, workflow, or deployment was performed. `dist/` and `node_modules/` are ignored; the current build contains 70 files. Only `.env.example` is present in `react-app/`; no environment values were read or reported. The project-root `AGENTS.md` is absent in this worktree; Astryx doctor also reports no agent-doc file.

### Decisions and gates still open

- The owner must confirm whether new uploads should remain public by default (`is_public = true`) or whether the application’s default should change in a separately approved task. This implementation preserves the current default.
- A “hidden” photo is not Storage-private until the bucket is private and effective server/database policies authorize intended access. Do not treat `is_public = false` as protection against direct object access while the bucket is public.
- A failed delete cleanup is recoverable only while the Admin retry entry remains in memory. If the session ends first, an approved Storage inventory/reconciliation process is needed.
- Staging must verify anonymous, regular-user and Admin reads/writes; signed URL expiration/refresh; upload, cancellation, retry and deletion; private-object direct URL denial; and the actual legacy-hosting state. Live RLS/grants/policies and GitHub Pages settings remain unverified.

**Production verdict: NO-GO.** No production cutover is approved until the bucket is private, effective policies and role behavior pass staging, legacy hosting is resolved, and the owner explicitly approves the visibility default and production change.

## Environment and scope

- Worktree: `D:\my-personal-cloud-release-react-pages`
- Branch: `release/react-pages`
- HEAD and merge-base: `9b71d8ae06b09a7b02755671539b68c9066479a3`
- No staged files and no commits ahead of `origin/main`.
- The original 41-path release set remains present; no legacy HTML/CSS/JS source was removed. Current implementation paths are listed in the latest section. Build output and installed dependencies are ignored.
- The root `package.json` is absent from this release worktree. It was not read from or executed in the main worktree.
- `react-app/package.json` defines:
  - Build: `npm run build` → `vite build`
  - Lint: `npm run lint` → `eslint .`
  - Unit tests: `npm test` → `node --test`

## Build, lint, and unit tests

| Check | Result | Details |
|---|---|---|
| Initial production build | FAIL (environment/dependency setup) | Exact error: `'vite' is not recognized as an internal or external command, operable program or batch file.` `react-app/node_modules` was absent. |
| Dependency install | PASS | `npm ci` installed 262 packages; `linkedom@^0.18.15` was then declared directly for DOM behavior tests. npm reported 0 vulnerabilities after the change. |
| Production build | PASS | Vite 8.4.2 built successfully. `react-app/dist` contains 70 files, including all six HTML entries. |
| Lint | PASS | `npm run lint` completed with exit code 0 and no reported lint errors. |
| Unit tests | PASS | Latest complete run: 67 passed, 0 failed, 0 cancelled, 0 skipped. |
| Astryx doctor | PASS with warning | `npx astryx doctor --built dist`: 24 pass, 0 fail, 1 warning, 12 info. The warning is `cli-on-path` (the first `astryx` on PATH is not this project's CLI); no built-output checks failed. |

Tests use mocked Supabase query/auth/storage clients, fake XHR, fake time, and a lightweight DOM. No test called the production database or Storage, and no real upload/update/delete was performed.

## Output and Git state

- Build output is confined to `react-app/dist/` (70 files); `git check-ignore` confirms it is ignored.
- Dependencies are in `react-app/node_modules/`; that directory is also ignored.
- After validation, the release branch remains `release/react-pages` at `9b71d8ae06b09a7b02755671539b68c9066479a3`.
- No staged files or commits were created. Current implementation file paths are listed in the latest section; the audit document remains untracked.
- No GitHub workflow or deployment was run.
- No `.env.local` file was present; only `react-app/.env.example` was found. A scan found no JWT-like values in the built assets and no `service_role` marker in React source/build. The bundled Supabase SDK contains a literal `sb_secret_` prefix check for key-format detection; this is SDK code, not a credential.

## Blockers retained

### Production blockers retained

1. The `photos` Storage bucket is public. The `is_public` database flag does not prevent direct access to an object URL. See [`schema.sql`](./database/schema.sql) and [`storage.js`](./react-app/src/lib/storage.js).
2. The frontend cancellation fix is implemented and covered by mocked unit tests, but it has not been exercised against a private-bucket staging project. Production behavior and Storage cleanup permissions remain unverified. See [`AdminPage.jsx`](./react-app/src/pages/AdminPage.jsx) and [`upload-queue.js`](./react-app/src/lib/upload-queue.js).

### Other review findings

- Deleting the photo row before deleting its Storage object can leave an orphaned public object if Storage deletion fails.
- Tag associations are deleted before replacement tags are stored, so a later error can leave tags missing.
- Album/tag visibility, album-query scalability, and preserving sort in shared URLs still require the decisions and work recorded in the existing audit.
- GitHub Pages settings/Variables/Environment and live Supabase RLS, Storage policies, Admin permissions, and real-account behavior remain unverified.

## Verdict

- Local lint, mocked unit tests, production build, and Astryx doctor: **PASS** (doctor has one non-blocking PATH warning).
- Production readiness: **NO-GO**. The `photos` bucket is still public, and no live Supabase policy/access test or GitHub production-setting verification was performed.
- No production data was accessed or changed.

## Plan đề xuất xử lý hai MUST FIX

Phần kế hoạch dưới đây là lịch sử đề xuất trước khi triển khai. Kết quả thực hiện và trạng thái mới được ghi ở mục **Kết quả triển khai MUST FIX** bên dưới; mục lịch sử không còn phản ánh trạng thái source hiện tại.

### MUST FIX 1 — Upload cancellation

1. **File và hàm liên quan**
   - `react-app/src/pages/AdminPage.jsx`: cleanup khi unmount (khoảng dòng 81–105), `removeQueued` (161–166), `uploadQueue` (168–251), nút “Hủy/Bỏ” (565–568).
   - `react-app/src/lib/upload.js`: `uploadFileWithProgress` (33–92) và `insertUploadedPhoto` (95–111).
   - `react-app/src/lib/upload.test.js`: hiện chỉ kiểm tra việc abort XHR; chưa kiểm tra worker/queue hay ranh giới ghi metadata.

2. **Nguyên nhân chính xác**
   - `uploadQueue` chạy `for (const item of queue)` trên snapshot state lúc bắt đầu. Hủy item đang chờ chỉ cập nhật React state; item vẫn còn trong snapshot và vòng lặp vẫn có thể upload.
   - Chỉ item hiện tại có `AbortController`. Abort chỉ nối với XHR; khi XHR `onload` chạy, listener abort bị gỡ và hàm upload resolve. Lời gọi `insertUploadedPhoto` sau đó không nhận signal, nên có thể ghi metadata dù người dùng bấm “Hủy”.
   - Nút “Hủy” vẫn hoạt động trong lúc queue chạy. Cleanup khi unmount cũng chỉ abort controller đang có; nó không thể hủy database request đã bắt đầu.

3. **Phương án sửa đề xuất**
   - Quản lý job bằng trạng thái có thể đọc đồng bộ từ `ref`/worker, không dựa vào snapshot `queue`: `queued → uploading → finalizing → completed` hoặc `cancelled/failed`.
   - Hủy job `queued`: đánh dấu cancelled trong nguồn trạng thái của worker để không bao giờ gọi upload.
   - Hủy job `uploading`: abort XHR, chờ worker kết thúc request, rồi thử xóa object theo `storagePath` trước khi báo hủy hoàn tất. Nếu kết quả XHR không rõ hoặc cleanup lỗi, hiển thị lỗi/retry thay vì báo thành công im lặng.
   - Chốt một ranh giới commit rõ ràng: trước khi gọi insert metadata, worker kiểm tra cancellation và chuyển đồng bộ sang `finalizing`; khi đã finalizing thì vô hiệu hóa nút Hủy và báo “đang lưu”. Như vậy mọi thao tác được xác nhận là “đã hủy” đều xảy ra trước request ghi metadata. Abort một HTTP request đang ghi không thể tự đảm bảo server chưa commit.
   - Nếu yêu cầu sản phẩm bắt buộc cho phép hủy cả trong lúc insert metadata, phương án thay thế là đợi kết quả rồi bù trừ bằng cách xóa row và object; phải xử lý cả trường hợp mất response nhưng server đã commit, phức tạp và không thể đảm bảo atomic chỉ bằng abort ở browser. Khuyến nghị phương án ranh giới commit rõ ràng.
   - Đối với queue nhiều file, worker bỏ qua mọi job đã cancelled và chỉ xử lý các job còn queued; giữ trạng thái đủ lâu để phản ánh lỗi cleanup.
   - Khi rời trang, đánh dấu cancelled các job còn queued/uploading và chạy cùng quy trình dọn object. Nếu đã finalizing thì không tuyên bố hủy thành công: cảnh báo trước khi rời trang hoặc để request hoàn tất và báo trạng thái không chắc chắn khi người dùng quay lại. Browser unload không thể bảo đảm rollback một request đã gửi.

4. **Khu vực có thể bị ảnh hưởng**
   - Upload từng ảnh, upload nhiều ảnh, trạng thái tiến độ, bỏ item đang chờ, hủy item đang tải, tags sau upload, cleanup khi rời Admin page và thông báo lỗi.
   - `uploadFileWithProgress` tiếp tục chịu trách nhiệm abort XHR; worker ở `AdminPage` chịu trách nhiệm quyết định job có được tiến tới insert metadata hay không.

5. **Unit test cần bổ sung**
   - Hủy item đang chờ trước lượt xử lý: không gọi upload, insert hoặc tags.
   - Hủy item đang upload: XHR abort; không gọi insert metadata; thử cleanup object và báo lỗi nếu cleanup thất bại.
   - Hủy sau khi upload response thành công nhưng trước ranh giới finalizing: không insert metadata, object được dọn.
   - Trong trạng thái finalizing: thao tác Hủy bị từ chối/vô hiệu hóa; insert chỉ xảy ra một lần và trạng thái cuối được báo đúng.
   - Hủy một item không làm worker upload item đó ở lượt sau; các item khác chưa hủy vẫn được xử lý.
   - Unmount khi queued/uploading: không insert metadata sau khi cancellation được xác nhận và cleanup object được thử. Unmount khi finalizing: không giả báo “đã hủy”; trạng thái/khả năng phục hồi phải được xử lý rõ.
   - Dùng fake XHR và client Supabase mock; không dùng `getSupabaseClient()` thật.

6. **Kiểm thử không ghi production**
   - Chạy unit tests với fake XHR và mock client; assert trực tiếp số lần gọi `photos.insert` và `storage.remove`.
   - Nếu cần kiểm thử Storage API thực, dùng Supabase local hoặc project staging với ảnh giả và tài khoản thử; không dùng endpoint/credentials production.
   - Không bật thử upload thật trong Admin production. Thao tác DB/Storage thật chỉ sau phê duyệt riêng và trong staging.

### MUST FIX 2 — Storage privacy

1. **File và hàm liên quan**
   - `react-app/src/lib/storage.js`: `getPhotoPublicUrl` (4–8), hiện gọi `getPublicUrl`.
   - Các call site React: `react-app/src/components/PhotoGallery.jsx` (9, 32), `AlbumGrid.jsx` (28), `react-app/src/pages/PhotoPage.jsx` (27 và lightbox media), `AdminPage.jsx` (350). Trang Home dùng `PhotoGallery`/`AlbumGrid`; Gallery dùng `PhotoGallery`; Albums dùng `AlbumGrid`.
   - `react-app/src/lib/public-data.js`: trả `storage_path` cho gallery/detail và `coverPath` cho album cover.
   - `react-app/src/lib/admin-data.js`: Admin tải `storage_path` để render thumbnails; upload/xóa object đi qua `upload.js` và helper Storage.
   - `database/schema.sql`: `photos.is_public`, `public.is_admin()`, bucket `photos` public và ba write policy hiện có. Đây chỉ là source trong repo, không xác nhận cấu hình đang chạy.
   - Legacy ngoài artifact React: `js/supabase.js` còn tạo public URL; `js/admin.js` dùng helper legacy đó. Workflow hiện build `react-app/dist`, nên legacy không vào artifact này; nếu legacy vẫn được host riêng thì cũng phải đưa vào phạm vi chuyển đổi trước khi chuyển bucket.

2. **Nguyên nhân chính xác**
   - Mọi React image hiện dùng một helper đồng bộ trả public URL. Các call site gồm thumbnail Gallery/Home, album cover, ảnh Photo detail, Lightbox gallery/detail và ảnh trong bảng Admin.
   - `PhotoGallery` đưa URL vào cả `<img>` và `useLightbox`; `PhotoPage` đưa cùng URL vào ảnh và Lightbox. `AlbumGrid` dùng cover path, Admin dùng cả ảnh public lẫn ảnh được đánh dấu private.
   - Public bucket cho phép đọc object trực tiếp theo URL, không phụ thuộc `photos.is_public`. Schema hiện có write policies cho Admin nhưng không có read policy Storage có giới hạn theo `is_public`; bucket public khiến RLS không phải lớp chặn download.
   - `insert ... on conflict do nothing` trong schema không đổi bucket đã tồn tại từ public sang private. Tình trạng bucket, grants và policy production cần được xác minh riêng, không suy ra từ file này.

3. **Phương án sửa đề xuất**
   - Khuyến nghị **bucket `photos` private + signed URL ngắn hạn**, giữ nguyên bucket ID, object paths và `photos.storage_path`; không cần chuyển object hay đổi schema bảng. Phương án giữ public bucket nhưng chỉ ẩn hàng metadata không giải quyết truy cập trực tiếp, nên không phù hợp.
   - Thay helper đồng bộ bằng helper bất đồng bộ tạo signed URL; đề xuất TTL **300 giây**, cache trong memory theo path và ngữ cảnh người dùng, làm mới trước hạn (ví dụ còn 60 giây), không lưu signed URL vào database, localStorage hay URL chia sẻ. Xóa cache app khi logout/đổi session.
   - Tạo signed URL theo nhu cầu hiển thị, không ký 500 ảnh Admin cùng lúc chỉ vì `loadAdminData` tải 500 hàng. Gallery/Lightbox, album cover và Admin thumbnail cần trạng thái loading/error; làm mới URL trước khi mở Lightbox và thử refresh một lần khi ảnh lỗi do URL hết hạn. `useLightbox` nhận `media` như prop và cập nhật khi mảng media đổi.
   - Link chia sẻ vẫn là `photo.html?id=...`, không phải signed URL. Signed URL là bearer token: ai nhận được có thể dùng tới khi hết hạn. Khi ảnh chuyển từ public sang private, signed token đã cấp không bị thu hồi tức thì; TTL giới hạn cửa sổ này nhưng không loại bỏ hoàn toàn. Nếu cần thu hồi tức thời phải đánh giá giải pháp mạnh hơn như đổi object key hoặc proxy có kiểm tra quyền từng request.
   - Giữ nguyên `storage_path`; khi bucket chuyển private, public URL cũ sẽ không còn là cơ chế truy cập được hỗ trợ. Kiểm tra CDN/cache và các liên kết object cũ. Legacy JS cần cập nhật nếu còn được phân phối ngoài artifact React.
   - **Chính sách Storage mong muốn** (chỉ đề xuất; chưa áp dụng):
     - `anon`: chỉ được `SELECT`/tạo signed URL cho object trong bucket `photos` khi có row `public.photos` khớp `storage_path = storage.objects.name` và `is_public = true`; không được insert/update/delete, không đọc object private.
     - `authenticated` không phải Admin: cùng quyền đọc ảnh public như anon; không đọc ảnh private và không ghi/xóa object.
     - Admin đã xác thực: được đọc mọi object thuộc bucket `photos`; insert/update/delete chỉ trong bucket này và chỉ khi predicate Admin phía database trả đúng. Policy UPDATE cần giới hạn cả row cũ (`USING`) lẫn row mới (`WITH CHECK`).
     - Trước khi áp dụng phải kiểm tra role grants và toàn bộ policy hiện có: policy permissive thường kết hợp theo OR, nên policy SELECT rộng còn sót có thể mở lại private object. Xác minh cả policy của `public.photos`, `storage.objects`, định nghĩa `public.is_admin()` và cấu hình bucket thật; không xem kiểm tra UI `profiles.is_admin` là thay thế RLS.
   - Triển khai theo thứ tự an toàn: thử với local/staging và dữ liệu giả; hoàn thiện helper/call sites; xác minh role matrix; sau phê duyệt riêng mới chuyển bucket production sang private và áp dụng policy đã review. Không thay đổi Supabase thật trong kế hoạch này.

4. **Khu vực có thể bị ảnh hưởng**
   - Gallery infinite scroll và thumbnail lazy-loaded; Home featured gallery; album covers; Photo detail; Lightbox mở/chuyển ảnh; Admin thumbnail cho cả ảnh public/private; upload và delete Storage; ảnh đang mở khi URL hết hạn; link public Storage cũ.
   - `storage.js`/component image state cần xử lý async và lỗi quyền/expiry. Album/gallery metadata query có thể giữ nguyên nếu tiếp tục trả storage path và policy `photos.is_public` thật sự đúng.

5. **Unit test cần bổ sung**
   - Helper gọi `createSignedUrl` đúng bucket/path/TTL và truyền lỗi rõ ràng.
   - Cache dùng lại URL còn hạn, refresh khi tới ngưỡng hết hạn, không tái sử dụng cache giữa session/Admin và user khác; logout xóa cache phía client.
   - `PhotoGallery`/Lightbox cập nhật `media` sau khi URL được ký và dùng URL mới khi mở lại; album cover và Admin thumbnail hiển thị loading/error thay vì public URL fallback.
   - Không có fallback `getPublicUrl` khi signing thất bại.
   - Unit tests không thể chứng minh RLS: cần kiểm tra role matrix riêng ở local/staging.

6. **Kiểm thử không ghi production**
   - Unit tests dùng mock `storage.from(...).createSignedUrl`, đồng hồ giả và ảnh giả; không gọi Supabase production.
   - Local/staging với bucket private và object/row giả: anon và user thường ký/tải được ảnh public, bị từ chối với ảnh private và mọi thao tác ghi; Admin ký được public/private, ghi/xóa chỉ trong `photos`.
   - Kiểm tra link public cũ bị từ chối sau khi bucket private; signed URL hết hạn sau TTL; UI refresh được khi thumbnail/Lightbox cần ảnh lần nữa; link chia sẻ ứng dụng vẫn chỉ chứa photo ID.
   - Trong production chỉ review cấu hình/policy ở chế độ đọc và kiểm tra tên biến; không upload, update, delete hay thử CRUD trên dữ liệu thật.

### Thứ tự triển khai sau khi được duyệt

1. Sửa queue state/cancellation boundary và thêm unit tests mock cho queue; kiểm tra cancel queued, active, finalizing và unmount.
2. Implement signed URL helper/cache và cập nhật tất cả call sites React; bổ sung unit tests helper/component.
3. Kiểm tra source legacy còn được host không; nếu có, cập nhật hoặc loại khỏi phạm vi triển khai trước khi chuyển bucket.
4. Kiểm tra cấu hình Supabase thực tế ở chế độ đọc; dựng policy/bucket private trên local hoặc staging và chạy role matrix với dữ liệu giả.
5. Chỉ sau khi staging đạt và có phê duyệt riêng mới lập kế hoạch cutover production; kiểm tra lại anon, user thường, Admin, URL hết hạn và cache. Không có thay đổi production được cho phép bởi kế hoạch này.

**Verdict production: NO-GO.** Frontend upload cancellation is implemented locally. Signed URL rendering is implemented locally, but the bucket remains public and live Storage policies/permissions have not been verified.

## Kết quả triển khai MUST FIX

### MUST FIX 1 — Upload cancellation

**Frontend status: implemented; local verification PASS.**

- `createUploadQueue` in `react-app/src/lib/upload-queue.js` owns the job states (`queued`, `uploading`, `finalizing`, `completed`, `cancelled`, `failed`).
- Cancelling queued work marks it cancelled before the worker can upload it. Cancelling an active XHR aborts it and attempts to remove the object; if the request had not started, no unnecessary Storage delete is attempted.
- The worker checks cancellation after upload and before entering `finalizing`; metadata and tags are not written after an accepted cancellation.
- Individual and whole-queue cancellation are supported. Whole-queue cancellation skips all remaining jobs. Cancellation is refused during `finalizing`; the UI disables the cancel controls and reports that it is completing.
- XHR cancellation uses `AbortError`; normal failures remain `failed`. Admin callbacks are guarded by a run ID, and stopped managers suppress late state updates.
- Boundary limitation: once the UI enters `finalizing` and the metadata request has started, browser cancellation cannot guarantee rollback of a server-side write. The UI intentionally locks cancellation at that point.

### MUST FIX 2 — Storage privacy

**Frontend status: signed URL implementation complete; production privacy remains blocked.**

- React image call sites now use the shared `PhotoImage` component or `usePhotoLightbox`; production React source has no `getPublicUrl`/`getPhotoPublicUrl` call site.
- `react-app/src/lib/storage.js` signs `photos` objects for 300 seconds, caches in memory, deduplicates concurrent signing requests, and schedules refresh 60 seconds before expiry. Auth-state changes clear the cache.
- Gallery thumbnails, album covers, photo detail, and Admin thumbnails sign lazily when visible. Gallery/Photo lightboxes sign media only when opened and refresh while open.
- Legacy public/signed Storage URLs are normalized to object paths and then signed; invalid paths fail explicitly. Signing errors have no public URL fallback.
- Signed URLs are held only in runtime component state/cache; photo metadata continues to store `storage_path`, and share links continue to use photo IDs.
- `database/schema.sql` and the live Supabase project were not changed. The `photos` bucket remains public until the owner changes it manually; the signed URL frontend alone does not make public objects private.
- Legacy root JavaScript still uses public URLs. The Pages workflow builds only `react-app/dist`; if the old root pages are still hosted elsewhere, they must be migrated before making the shared bucket private.

### Files changed or added for the earlier MUST FIX implementation (historical)

- Modified: `react-app/src/App.jsx`, `react-app/src/components/AlbumGrid.jsx`, `react-app/src/components/PhotoGallery.jsx`, `react-app/src/lib/storage.js`, `react-app/src/lib/upload.js`, `react-app/src/pages/AdminPage.jsx`, `react-app/src/pages/PhotoPage.jsx`, `react-app/package.json`, `react-app/package-lock.json`.
- Added: `react-app/src/components/PhotoImage.js`, `react-app/src/components/PhotoImage.test.js`, `react-app/src/lib/storage.test.js`, `react-app/src/lib/upload-queue.js`, `react-app/src/lib/upload-queue.test.js`, `react-app/src/lib/usePhotoLightbox.js`.
- Updated this report: `FINAL_PRODUCTION_AUDIT.md`.
- No database/schema/policy files, old root HTML/CSS/JS files, GitHub workflow, or production configuration were changed.

### Final local checks

| Check | Result | Evidence |
|---|---|---|
| `npm run lint` | PASS | Exit code 0; no ESLint diagnostics. |
| `npm test` | PASS | At that earlier checkpoint: 54 passed; 0 failed/cancelled/skipped. The latest run is recorded above. |
| `npm run build` | PASS | At that earlier checkpoint: Vite 8.4.2; six HTML entry points and 73 output files in ignored `react-app/dist/`. The latest build contains 70 files. |
| `npx astryx doctor --built dist` | PASS with warning | 24 pass, 0 fail, 1 warning, 12 info; warning is CLI PATH resolution, not a built-output failure. |
| Git state | PASS | `release/react-pages`, HEAD unchanged at `9b71d8ae06b09a7b02755671539b68c9066479a3`; no staged files or commits. |
| Production Supabase | NOT TESTED | No production requests or writes were made. |

### Thay đổi Supabase và kiểm thử staging bắt buộc

1. In a separate staging project, make bucket `photos` private without changing object paths or database schema.
2. Review and test `storage.objects` policies and grants for anon, authenticated non-admin, and Admin. Public reads/signing must be limited to objects whose matching `photos` row is public; regular users must not write; Admin access must be explicitly restricted to the `photos` bucket. Check existing permissive policies and Admin predicate before applying anything.
3. Use fake staging rows/objects to verify anon and regular users can sign/read public photos but are denied private photos and writes; Admin can read public/private objects and only perform authorized writes/deletes.
4. Verify direct legacy public object URLs fail after the bucket is private; signed URLs work, expire, and refresh; Gallery/Albums/Photo/Lightbox/Admin all render correctly under the tested roles.
5. In staging, cancel a queued item, an active transfer, and a whole batch; verify no metadata row exists after an accepted cancellation and that the object is cleaned up. Verify cancellation is locked during finalization and inspect any cleanup failure rather than treating it as success.
6. Confirm whether the legacy root pages are hosted separately and migrate them before the shared bucket is made private.
7. Only after staging passes, review production policies/bucket settings in read-only mode, obtain explicit approval, and plan a separate production cutover. No production changes are authorized by this implementation.

**Production verdict: NO-GO.** Do not publish or cut over the bucket until private Storage configuration, role-based staging tests, and GitHub production settings have been verified.

## Supabase Staging Readiness — source-grounded plan

**Scope and evidence:** reviewed on branch `release/react-pages`, HEAD `9b71d8ae06b09a7b02755671539b68c9066479a`. This is a repository-only review. No Supabase project was contacted, no SQL was run, and no application code or Supabase configuration was changed in this stage. [`database/schema.sql`](./database/schema.sql) is the only SQL file found; it is an initial setup script, not a versioned migration history.

### What the repository establishes

- `public.photos` stores `storage_path` (unique text), `is_public` (default `true`), and `uploaded_by` (default `auth.uid()`). There is no constraint tying the object path to `uploaded_by`, and no per-owner read policy. A normal user therefore has no private-photo access in this schema, even to a photo whose `uploaded_by` matches their user ID.
- `photos_read` allows rows where `is_public` is true or `public.is_admin()` is true. `photos_write` is Admin-only. `public.is_admin()` is `SECURITY DEFINER`, checks `public.profiles.is_admin`, and pins `search_path` to `public`. The schema grants function execution to `anon` and `authenticated`; it does not grant users permission to update their own `profiles.is_admin`.
- `storage.objects` has Admin-only INSERT, UPDATE, and DELETE policies for bucket `photos`. The UPDATE policy in the schema has no explicit `WITH CHECK`; the proposed policy below makes the new-row check explicit. **There is no Storage SELECT policy in the schema.** The bucket is inserted with `public = true`; `ON CONFLICT (id) DO NOTHING` will not make an existing bucket private.
- The schema does not declare explicit privileges or enablement for RLS on `storage.objects`. Supabase's live table grants, effective RLS state, policy set, and function owner must be inspected on staging; a policy alone does not grant SQL table privileges.
- `albums_read` and `tags_read` allow public reads; there is no album privacy column/policy in this schema. Album/tag metadata may therefore be public even when a related photo is private.
- React public queries filter photos on `is_public = true` in [`public-data.js`](./react-app/src/lib/public-data.js); Admin reads private rows after sign-in in [`admin-data.js`](./react-app/src/lib/admin-data.js). The UI check of `profiles.is_admin` in that module is not an authorization boundary; the database/Storage policies must enforce access independently.
- React resolves objects through [`storage.js`](./react-app/src/lib/storage.js), using signed URLs with a 300-second TTL, in-memory cache and refresh margin, with no public-URL fallback. The generated object path in [`upload.js`](./react-app/src/lib/upload.js) starts with the current user ID, but the schema does not enforce that convention.

### Proposed access matrix

| Subject | Public photo metadata/object | Private photo metadata/object | Upload / update / delete |
|---|---|---|---|
| Anon | Read public rows/objects through permitted Storage API access; a signed URL may be created only for a matching object whose photo row has `is_public = true` | Denied; no matching public row may authorize signing or object reads | Denied |
| Authenticated non-Admin | Same public-read access as anon | Denied. `uploaded_by` does not grant owner access in the current schema | Denied |
| Admin | Read public and private photos/objects in bucket `photos` | Allowed through the database Admin predicate | Allowed only in bucket `photos`, subject to Admin policy |

This is the model actually supported by the repository: public photos plus Admin-managed private photos. If owners should later access their own private photos, that requires an explicit, reviewed ownership policy and a trustworthy path/metadata relationship; neither is present here and no such access should be inferred.

### Storage policy design

For a private bucket, signing and reading should be gated by `storage.objects` SELECT. Match the Storage object name exactly to `photos.storage_path`; allow non-Admins only when a matching metadata row is public, and allow Admins to read all objects in this bucket (including orphans for administration). A SELECT policy authorizes access to public objects through the permitted Storage API; do not assume signed URLs are the only possible read path. Private objects must remain denied to non-Admins. Keep INSERT/UPDATE/DELETE Admin-only and bucket-scoped. The metadata subquery is safe only if effective table grants and `public.photos` RLS match the repository schema.

The following is an **illustrative staging-only draft, not executed and not ready for production**. First inventory every existing `storage.objects` policy and relevant grant. PostgreSQL permissive policies can combine with OR; an extra broad policy can defeat these restrictions. The `DROP POLICY` statements target only names found in the repository schema and must not be used to replace unknown live policies without reviewing them.

```sql
-- STAGING ONLY, after reviewing the complete effective policy/grant inventory.
drop policy if exists photos_obj_select on storage.objects;
create policy photos_obj_select on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'photos'
    and (
      public.is_admin()
      or exists (
        select 1
        from public.photos p
        where p.storage_path = storage.objects.name
          and p.is_public = true
      )
    )
  );

drop policy if exists photos_obj_insert on storage.objects;
create policy photos_obj_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and public.is_admin());

drop policy if exists photos_obj_update on storage.objects;
create policy photos_obj_update on storage.objects
  for update to authenticated
  using (bucket_id = 'photos' and public.is_admin())
  with check (bucket_id = 'photos' and public.is_admin());

drop policy if exists photos_obj_delete on storage.objects;
create policy photos_obj_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and public.is_admin());

-- Apply only after the policies and required grants have been verified in staging.
update storage.buckets set public = false where id = 'photos';
```

Before any later use, confirm the `photos` bucket row exists and that the final update changed exactly that row. Confirm SELECT/INSERT/UPDATE/DELETE grants for the intended roles, RLS is enabled on `storage.objects`, `public.is_admin()` executes correctly for anon/authenticated and Admin, and no unreviewed permissive policies remain. Do not re-run the whole `schema.sql` against an existing project: it contains non-idempotent table/constraint/policy/trigger creation, and its bucket insert does not change privacy.

### Staging procedure with explicit outcomes

| Step | Action | PASS | FAIL / stop condition |
|---|---|---|---|
| 1. Isolate staging | Create or identify a separate Supabase project, with separate app configuration and test accounts. Use synthetic images and metadata only; do not copy production photos or credentials. | Project identity is verified as staging and test data is synthetic. | Project identity is ambiguous, shares production credentials/data, or is the production project. |
| 2. Establish schema | On a new empty staging project, review and apply the repository schema as an initial setup; on an existing staging project, compare its schema and prepare a reviewed additive change instead of rerunning the setup file. Create a test Admin only through controlled staging administration. | Required tables, constraints, function, triggers, RLS and expected public-table grants are present; non-Admin test account has `is_admin = false`. | Schema differs unexpectedly, script would duplicate objects, or Admin status can be changed through an ordinary client session. |
| 3. Inventory Storage authorization | Inspect the actual bucket flag, all `storage.objects` policies, grants, RLS enablement, and `public.is_admin()` definition/owner/behavior. Resolve all extra or broad policies before proceeding. | Only reviewed policies/grants exist; the Admin predicate succeeds only for the designated staging Admin; public photo metadata is readable as intended. | Any unknown permissive policy, broad grant, missing/ineffective RLS, or untrusted Admin predicate remains. |
| 4. Install policies and privatize staging | Apply a reviewed staging-only policy migration; first preserve bucket ID, object paths, and synthetic data. Switch only the `photos` bucket to private after policy/grant checks. | Bucket is private; all synthetic object paths and metadata rows remain; exactly one intended bucket row changed. | Wrong bucket changed, objects/metadata are missing, or policy setup is incomplete. |
| 5. Test public access | With no session and with a normal authenticated account, request signed URLs and load synthetic public photos through Gallery, album cover, Photo detail and Lightbox. | Public photos load; each signed URL corresponds to a matching public metadata row; no public URL is used as fallback. | Public content fails or any private/orphan object can be signed/read by either role. |
| 6. Test private denial | With anon and normal user, attempt both `createSignedUrl` and direct access through the legacy public-object URL for a synthetic private object. Also try unauthorized Storage writes using the client API, not only hidden UI controls. | No private image bytes are returned and no private URL can be signed; writes are denied. Exact HTTP status may vary by Storage endpoint, but access must fail. | Any private bytes/URL are returned, or a non-Admin write succeeds. |
| 7. Test Admin operations | With the designated Admin session, read public/private objects, upload a synthetic image, cancel queued and active uploads, and delete a synthetic photo/object. Verify metadata and object state directly in staging. | Admin can perform intended operations; canceled jobs do not create metadata; deletion completes or any partial failure is visible and recorded. | Admin cannot operate, a canceled upload creates metadata, or a partial delete is reported as full success. Current `deletePhotoAndObject` deletes the photo row before removing the Storage object, so a failed removal can leave an orphan; explicitly test and record that case. |
| 8. Test URL expiry and refresh | Use the React implementation with staging credentials; verify the 300-second URL expires, a stale URL is refreshed when needed, and expired/direct URLs do not expose the object. Do not print URL tokens into logs or reports. | Expired URL stops working; the UI obtains a fresh signed URL when needed; no URL is persisted to DB/localStorage or shared links. | Old URL continues to work beyond the expected window, UI falls back to public URL, or a token is persisted/leaked. |
| 9. Resolve legacy hosting | Check the actual GitHub Pages site and any DNS/hosting account that may serve root legacy files. Verify old `index.html`, `gallery.html`, `albums.html`, `photo.html`, `login.html`, and `admin.html` are either not served or have been migrated. | No active legacy host depends on public URLs, or every active legacy flow has been migrated and staging-tested against private Storage. | Any active legacy page still uses public URLs when the shared bucket is private. |
| 10. Sign off staging | Record test account roles, policy/grant inventory, browser results and cleanup of synthetic data. Keep production credentials and data out of this test. | All steps above pass with evidence and the owner approves a separate production plan. | Any test is skipped, inconclusive, or fails. Keep production at NO-GO. |

### Legacy compatibility evidence

The six root HTML pages load the legacy scripts (`js/supabase.js` and page-specific JS). [`js/supabase.js`](./js/supabase.js) calls `getPublicUrl`; the legacy Home, Gallery, Albums, Photo and Admin flows use that helper. In particular, legacy Admin renders rows including private photos with a public URL, so its thumbnails will fail after the bucket is private; public pages also rely on public URLs. The GitHub Pages workflow [`deploy-pages.yml`](./.github/workflows/deploy-pages.yml) uploads only `react-app/dist`; the README likewise describes the React artifact. The repository has no other workflow or recognizable Netlify/Vercel/Firebase/Cloudflare host configuration. This proves the configured workflow's artifact scope, **not** whether a previous deployment, custom domain, or independent host still serves the legacy pages. That must be checked in the actual hosting account/DNS before cutover.

### Risks, rollback and production cutover gates

- **Privacy risk:** while `storage.buckets.public` is true, the `is_public` metadata flag does not protect direct object URLs. After privatizing, signed URLs are bearer tokens usable by anyone who receives them until expiry; the app's 300-second TTL limits but does not instantly revoke a previously issued URL.
- **Policy risk:** the source schema is not proof of live state. Any additional permissive `storage.objects` policy or grant can widen access; Admin UI checks do not replace RLS. Storage SELECT must be permitted for URL signing, while its RLS expression must restrict non-Admins to matching public rows.
- **Metadata/path risk:** the current schema uniquely constrains `storage_path` but does not FK it to a Storage object or tie its prefix to `uploaded_by`. The proposed checks are safe only if untrusted clients cannot write `photos` metadata or Storage objects. Verify both effective policies and grants.
- **Legacy risk:** an unknown independent host may break when the bucket becomes private. React's shared signed-URL resolver does not update the legacy JavaScript.
- **Rollback:** preserve object paths/data; deploy and verify the signed-URL-capable application before a private-bucket cutover. If the private configuration fails, prefer restoring a known-good signed-URL-capable app/policy while keeping the bucket private. Reverting the bucket to public restores old URL behavior but exposes **all** bucket objects, including rows marked private; do not use that as an automatic rollback. It requires explicit owner approval and a separate privacy decision.
- **Production cutover is blocked until:** staging steps 1–10 pass; live production policy/grant/bucket state has been reviewed read-only; active legacy hosting is resolved; backup/rollback responsibilities and a maintenance window are agreed; and the owner explicitly approves a separate production change. No production changes are authorized by this report.

**Current staging status: NOT TESTED. Production verdict remains NO-GO.** Source inspection identified a viable policy design, but no real Supabase state, role behavior, Storage response, or hosting configuration was verified. This turn changed only this report; no SQL, build, test, Supabase operation, Git staging, commit, push or deployment was performed.

## Static source audit — 2026-12-11

### Areas reviewed

- React image reads: Home/featured, Gallery/infinite scroll, Albums/covers, Photo detail, Admin thumbnails, Lightbox, shared signed-URL cache/expiry.
- React write flows: file validation, Storage upload/cancel, photo metadata insert, tags, photo edits/publicity, album create/update/delete/cover, photo and object deletion.
- Legacy public URL helper and the legacy Home, Gallery, Albums, Photo, Admin pages that call it.
- Relevant error handling in upload queue, Admin actions, photo/tag updates, album actions, and image signing.
- Compared all findings below with the earlier audit. Existing concerns about the public bucket, missing Storage SELECT policy, legacy hosting uncertainty, tag partial writes, delete-orphan risk, 500-photo limit, and signed URL lifetime were already noted in broad terms; this section adds precise source locations, severity, and newly found cases.

### Findings and classification

| ID / severity | Evidence and impact | Required action |
|---|---|---|
| S-01 — **MUST FIX: visibility intent before production** | Admin upload saves photo metadata without an `is_public` value in [`AdminPage.jsx:262`](./react-app/src/pages/AdminPage.jsx#L262) and [`upload.js:104`](./react-app/src/lib/upload.js#L104). The repository schema defaults `photos.is_public` to `true` at [`schema.sql:23`](./database/schema.sql#L23), and the upload form exposes album/tags but no visibility choice at [`AdminPage.jsx:580`](./react-app/src/pages/AdminPage.jsx#L580). With the proposed private-bucket policy, objects whose rows are public remain readable to anon. A private bucket therefore does **not** make every uploaded photo private. The effective production DB default has not been verified. | Before cutover, the owner must explicitly approve public-by-default uploads. If that is not intended, change the application/schema plan so new uploads are private unless deliberately published; do not assume the bucket switch provides this behavior. |
| S-02 — **MUST FIX before private cutover if legacy pages are still hosted** | [`js/supabase.js:7`](./js/supabase.js#L7) builds public URLs; [`js/supabase.js:37`](./js/supabase.js#L37) uses them for Home/Gallery cards, and [`js/supabase.js:48`](./js/supabase.js#L48) for album covers. The page callers are [`home.js:3`](./js/home.js#L3), [`home.js:8`](./js/home.js#L8), [`gallery.js:22`](./js/gallery.js#L22), [`albums.js:1`](./js/albums.js#L1), [`photo.js:20`](./js/photo.js#L20), and [`admin.js:23`](./js/admin.js#L23). Root [`index.html:7`](./index.html#L7), [`gallery.html:6`](./gallery.html#L6), [`albums.html:4`](./albums.html#L4), [`photo.html:4`](./photo.html#L4), and [`admin.html:17`](./admin.html#L17) load the affected legacy scripts. The source does not establish whether those pages are currently served. | Verify actual Pages/custom-domain/other-host state. Retire the legacy pages or migrate their image reads to the private-bucket access model before changing the shared bucket. Do not treat the React-only workflow artifact as proof that no old host exists. |
| S-03 — **MUST FIX before private cutover** | [`schema.sql:96`](./database/schema.sql#L96) creates `photos` as public; [`schema.sql:100`](./database/schema.sql#L100), [`schema.sql:102`](./database/schema.sql#L102), and [`schema.sql:104`](./database/schema.sql#L104) define write policies but no Storage SELECT policy. A private bucket needs an effective SELECT policy for intended reads/signing, and table grants/RLS/policies in the live project remain unknown. | Keep the current staging/production gates from the preceding section: inventory all effective policies/grants, apply and verify the reviewed policy only in staging, then test anon, regular user, and Admin. No production state can be inferred from this file. |
| S-04 — **SHOULD FIX: tag updates can partially apply and upload success can hide tag failure** | [`admin-data.js:68`](./react-app/src/lib/admin-data.js#L68) deletes existing photo-tag links before upserting/reinserting them; a later error leaves the previous links removed. Photo edit updates the photo row before tags at [`AdminPage.jsx:350`](./react-app/src/pages/AdminPage.jsx#L350) and [`AdminPage.jsx:363`](./react-app/src/pages/AdminPage.jsx#L363), so a tag error can leave the photo fields saved while the edit action reports failure. During upload, [`AdminPage.jsx:274`](./react-app/src/pages/AdminPage.jsx#L274) catches tag errors without failing the job; [`AdminPage.jsx:315`](./react-app/src/pages/AdminPage.jsx#L315) then reports the completed upload, potentially replacing the earlier tag-error notice. | Report photo/tag partial success distinctly and preserve a retry/recovery path. Avoid deleting old associations before replacement succeeds; use an atomic server-side operation if all-or-nothing tag edits are required. |
| S-05 — **SHOULD FIX: photo deletion can leave an orphan** | [`admin-data.js:141`](./react-app/src/lib/admin-data.js#L141) deletes the `photos` row before removing the Storage object. If removal fails, the function throws after metadata is gone. While the bucket is public, the remaining object may still be directly readable; under the proposed private policy, a metadata-matched public-read rule should deny anon access to the orphan, but the Admin UI lists photo rows rather than orphan objects. The action is called from [`AdminPage.jsx:502`](./react-app/src/pages/AdminPage.jsx#L502). | Before cutover, inventory and resolve any existing orphan objects using staging/approved administrative procedures. Preserve the partial-failure state in operator guidance and verify failed removal is not presented as full success. |
| S-06 — **SHOULD FIX: Lightbox refresh may retry continuously after signing failure** | [`usePhotoLightbox.js:77`](./react-app/src/lib/usePhotoLightbox.js#L77) schedules from cached expiry; [`usePhotoLightbox.js:86`](./react-app/src/lib/usePhotoLightbox.js#L86) catches signing errors but still reaches [`usePhotoLightbox.js:98`](./react-app/src/lib/usePhotoLightbox.js#L98) and schedules again. Once the cached URL is inside the refresh margin, [`storage.js:88`](./react-app/src/lib/storage.js#L88) returns a zero delay (see [`storage.js:93`](./react-app/src/lib/storage.js#L93)). If refresh keeps failing while the Lightbox stays open, this can cause repeated immediate signing requests. | Add bounded retry/backoff or stop automatic scheduling after failure until a deliberate retry; keep the error visible. This is a static control-flow finding, not a reproduced runtime failure. |
| S-07 — **SHOULD FIX: Lightbox signs the entire loaded list on open** | [`usePhotoLightbox.js:49`](./react-app/src/lib/usePhotoLightbox.js#L49) passes every `photos` entry to `resolvePhotoMedia`; [`storage.js:96`](./react-app/src/lib/storage.js#L96) maps all entries and resolves them together. Gallery accumulates paginated results and passes the list to `PhotoGallery` at [`GalleryPage.jsx:296`](./react-app/src/pages/GalleryPage.jsx#L296), which supplies it to the Lightbox at [`PhotoGallery.jsx:7`](./react-app/src/components/PhotoGallery.jsx#L7). Opening Lightbox after long scrolling can therefore create a burst of signing work for every loaded image, not just the current/adjacent images. | Consider signing only the current image and the images needed for navigation, or otherwise bound/constrain the batch. Measure against realistic large galleries before production. |
| S-08 — **SHOULD FIX: signed-image errors have no explicit retry control** | A signing failure is stored and rendered by [`PhotoImage.js:65`](./react-app/src/components/PhotoImage.js#L65) and [`PhotoImage.js:125`](./react-app/src/components/PhotoImage.js#L125). An image-load failure triggers one forced refresh at [`PhotoImage.js:103`](./react-app/src/components/PhotoImage.js#L103), but a failed signing request or a second load failure leaves an error message without a user retry action. | Add an explicit retry path or document that reload is required after transient signing/network failures. There is intentionally no public-URL fallback. |
| S-09 — **SHOULD FIX if Admin must inspect private photos at full size** | Admin rows can sign/render thumbnails, e.g. [`AdminPage.jsx:422`](./react-app/src/pages/AdminPage.jsx#L422), and the Admin query includes private rows in [`admin-data.js:44`](./react-app/src/lib/admin-data.js#L44). The public detail query [`public-data.js:168`](./react-app/src/lib/public-data.js#L168) filters to `is_public = true`; Admin has no private-photo detail/Lightbox route. | Confirm expected Admin UX. If full-size review of private photos is required, provide a separately Admin-gated detail/preview path backed by database/Storage authorization; do not simply remove the public query filter. |
| I-01 — **INFORMATIONAL: public album/tag metadata** | The schema's [`albums_read` policy at schema.sql:74](./database/schema.sql#L74) permits public album reads; [`fetchAlbums` at public-data.js:70](./react-app/src/lib/public-data.js#L70) reads albums without a visibility filter and separately uses public photos for covers at [`public-data.js:82`](./react-app/src/lib/public-data.js#L82). This exposes album metadata even when an album contains private photos; there is no album-privacy model in the schema. | Confirm that album titles/descriptions and tag names are intended to be public. This is separate from object privacy. |
| I-02 — **INFORMATIONAL: signed URL is a temporary bearer capability** | The shared resolver issues 300-second URLs at [`storage.js:3`](./react-app/src/lib/storage.js#L3) and [`storage.js:67`](./react-app/src/lib/storage.js#L67). Changing `is_public` or removing a photo row cannot revoke a URL already issued; it may work until expiry. | Treat the configured lifetime as an explicit privacy trade-off. Staging should verify expiration and ensure URLs are not logged, persisted, or placed in share links. |
| I-03 — **INFORMATIONAL: Admin photo list is capped** | [`admin-data.js:51`](./react-app/src/lib/admin-data.js#L51) limits Admin photo rows to 500 newest entries. Older metadata is not manageable through this list, and orphaned objects are not represented by photo rows at all. | Ensure the owner has a separate, controlled inventory/cleanup procedure for older and orphaned objects; the current UI is not a complete Storage inventory. |
| I-04 — **INFORMATIONAL: album cover association is only partially enforced** | [`setAlbumCover` at admin-data.js:128](./react-app/src/lib/admin-data.js#L128) updates an album by ID with any supplied photo ID. The schema foreign key checks that the photo exists, not that it belongs to that album. The current Admin button passes the selected photo's own `album_id` at [`AdminPage.jsx:487`](./react-app/src/pages/AdminPage.jsx#L487), so the current UI path is aligned, but the helper/database do not enforce the relationship. | Preserve the current UI restriction; consider validating album membership if the helper gains other callers or data-integrity requirements tighten. |

### Verified behavior versus unresolved evidence

- **Static source confirmed:** React's production image path uses the shared signed-URL resolver; `getPublicUrl` appears in the React test mocks only, not the React runtime source. Public React queries filter photos by `is_public`. The Admin query requests photos without an `is_public` filter; the repository schema intends its Admin policy to expose private rows, but actual access depends on unverified live RLS. Admin renders returned rows via `PhotoImage`. Album covers are selected only from public-photo rows. Upload cancellation has a queued/uploading/finalizing state boundary, aborts active XHR, attempts object cleanup, and reports cleanup failures. Storage write errors from the album/photo CRUD helpers are thrown and surfaced by the Admin action wrapper; the tag sequence and photo-delete sequence above remain partial-write exceptions.
- **Legacy confirmed from source:** public URL generation is centralized in `js/supabase.js`; Home/Gallery cards, album covers, Photo detail, and Admin thumbnails call it. The root login page loads the shared helper but has no image rendering call identified in this review.
- **Not verified:** whether root legacy pages are currently hosted; actual production/staging bucket privacy, policies, grants, Storage RLS, Admin predicate behavior, object inventory/orphans, photo visibility defaults in the live DB, and real signed URL expiry/response behavior.

### Required gates

**Before switching any staging bucket to private:** complete the previous staging procedure; verify effective SELECT and write grants/policies, Admin predicate, synthetic object/metadata matching, public/private behavior, signing/expiry/refresh, upload cancellation and cleanup, deletion partial-failure handling, and legacy behavior for any staging host. Confirm the intended default visibility for new uploads.

**Before production cutover:** resolve all MUST FIX items; decide whether SHOULD FIX items S-04–S-09 are blockers for the intended UX and operational model; inspect production policies/grants/bucket read-only; determine whether legacy pages are still served; inventory orphan objects using approved administrative access; obtain explicit approval and a tested rollback plan. No production safety conclusion can be made from static source alone.

### Change boundary and verdict

This review changed only this audit document. No React or legacy source, SQL/schema, Supabase settings, or other worktree files were edited. No build, test, SQL, staging action, Git staging, commit, push, or deployment was performed. **Production remains NO-GO.**
