import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Badge } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Dialog } from '@astryxdesign/core/Dialog'
import { FileInput } from '@astryxdesign/core/FileInput'
import { Grid } from '@astryxdesign/core/Grid'
import { Heading } from '@astryxdesign/core/Heading'
import { List, ListItem } from '@astryxdesign/core/List'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { Section } from '@astryxdesign/core/Section'
import { Selector } from '@astryxdesign/core/Selector'
import { Table } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import PhotoImage from '../components/PhotoImage.js'
import {
  checkAdminAccess,
  createAlbum,
  deleteAlbum,
  deletePhotoAndObject,
  deleteTag,
  loadAdminData,
  removePhotoObject,
  setAlbumCover,
  setPhotoTags,
  updateAlbum,
  updatePhoto,
} from '../lib/admin-data.js'
import { useSupabaseClient } from '../lib/useSupabaseClient.js'
import { createUploadQueue } from '../lib/upload-queue.js'
import { usePhotoLightbox } from '../lib/usePhotoLightbox.js'
import {
  createStoragePath,
  getImageDimensions,
  insertUploadedPhoto,
  uploadFileWithProgress,
  validatePhotoFile,
} from '../lib/upload.js'
import {
  formatDate,
  formatFileSize,
  MAX_PHOTO_SIZE_BYTES,
  PHOTO_BUCKET,
} from '../lib/storage.js'
import LoadState from '../components/LoadState.jsx'

const uploadStatusLabels = {
  queued: 'Sẵn sàng',
  uploading: 'Đang tải lên…',
  finalizing: 'Đang hoàn tất…',
  cancelling: 'Đang hủy…',
  cancelled: 'Đã hủy',
  failed: 'Tải lên thất bại',
  completed: 'Đã tải lên',
}

function AdminPage() {
  const [authorized, setAuthorized] = useState(null)
  const [loading, setLoading] = useState(true)
  const [albums, setAlbums] = useState([])
  const [photos, setPhotos] = useState([])
  const [tags, setTags] = useState([])
  const [pageError, setPageError] = useState('')
  const [notice, setNotice] = useState('')
  const [noticeIsError, setNoticeIsError] = useState(false)
  const [queue, setQueue] = useState([])
  const [uploadAlbum, setUploadAlbum] = useState('')
  const [uploadTags, setUploadTags] = useState('')
  const [uploadPublic, setUploadPublic] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [editPhoto, setEditPhoto] = useState(null)
  const [editAlbum, setEditAlbum] = useState(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editAlbumId, setEditAlbumId] = useState('')
  const [editTags, setEditTags] = useState('')
  const [editPublic, setEditPublic] = useState(true)
  const [editFeatured, setEditFeatured] = useState(false)
  const [saving, setSaving] = useState(false)
  const [albumTitle, setAlbumTitle] = useState('')
  const [albumDescription, setAlbumDescription] = useState('')
  const [confirmAction, setConfirmAction] = useState(null)
  const [confirmLoading, setConfirmLoading] = useState(false)
  const [pendingStorageCleanup, setPendingStorageCleanup] = useState([])
  const previewsRef = useRef(new Map())
  const uploadQueueRef = useRef(null)
  const uploadRunIdRef = useRef(0)
  const preCancelledIdsRef = useRef(new Set())
  const { client, error: clientError } = useSupabaseClient()
  const photoLightbox = usePhotoLightbox(client, photos)

  const reload = useCallback(async () => {
    if (!client) return
    const data = await loadAdminData(client)
    setAlbums(data.albums)
    setPhotos(data.photos)
    setTags(data.tags)
  }, [client])

  useEffect(() => {
    const previews = previewsRef.current
    let active = true
    if (!client) return undefined

    async function initialize() {
      try {
        const access = await checkAdminAccess(client)
        if (!active) return
        setAuthorized(access.isAdmin)
        if (!access.isAdmin) return
        await reload()
      } catch (cause) {
        if (active) setPageError(cause.message || 'Không thể xác minh quyền quản trị.')
      } finally {
        if (active) setLoading(false)
      }
    }

    initialize()
    return () => {
      active = false
      uploadRunIdRef.current += 1
      uploadQueueRef.current?.stop()
      uploadQueueRef.current = null
      for (const url of previews.values()) URL.revokeObjectURL(url)
    }
  }, [client, clientError, reload])

  function showNotice(message, isError = false) {
    setNotice(message)
    setNoticeIsError(isError)
  }

  async function runAction(action, successMessage) {
    showNotice('')
    try {
      await action()
      showNotice(successMessage)
      try {
        await reload()
      } catch (cause) {
        showNotice(
          `${successMessage} Không thể làm mới dữ liệu: ${cause.message}`,
          true,
        )
      }
    } catch (cause) {
      if (cause.name === 'PhotoStorageCleanupError') {
        setPendingStorageCleanup((current) => [
          ...current.filter((item) => item.storagePath !== cause.storagePath),
          {
            storagePath: cause.storagePath,
            title: cause.photoTitle || 'Ảnh đã xóa metadata',
          },
        ])
        try {
          await reload()
          showNotice(
            `${cause.message} Có thể thử dọn lại object bên dưới.`,
            true,
          )
        } catch (reloadError) {
          showNotice(
            `${cause.message} Không thể làm mới danh sách: ${reloadError.message}`,
            true,
          )
        }
        return
      }
      showNotice(cause.message || 'Thao tác thất bại.', true)
    }
  }

  async function retryStorageCleanup(item) {
    try {
      await removePhotoObject(client, item.storagePath)
      setPendingStorageCleanup((current) =>
        current.filter((entry) => entry.storagePath !== item.storagePath),
      )
      showNotice(`Đã dọn object Storage của "${item.title}".`)
    } catch (cause) {
      showNotice(
        `Chưa dọn được object Storage của "${item.title}": ${cause.message}`,
        true,
      )
    }
  }

  async function addFiles(files) {
    const selected = Array.isArray(files) ? files : files ? [files] : []
    const existing = new Set(queue.map((item) => item.file))
    const additions = []

    for (const file of selected) {
      if (existing.has(file)) continue
      const validationError = validatePhotoFile(file)
      if (validationError) {
        showNotice(validationError, true)
        continue
      }
      const previewUrl = URL.createObjectURL(file)
      previewsRef.current.set(file, previewUrl)
      const dimensions = await getImageDimensions(file)
      additions.push({
        id: crypto.randomUUID(),
        file,
        previewUrl,
        dimensions,
        progress: 0,
        status: 'queued',
        error: '',
      })
    }
    if (additions.length) setQueue((current) => [...current, ...additions])
  }

  function removeQueued(item) {
    if (item.storageUploaded || item.cleanupPending || item.uploadStatusUnknown) {
      showNotice(
        'Không thể bỏ mục này khi object Storage đã tải lên hoặc chưa xác minh. Hãy hoàn tất metadata hoặc thử lại thao tác dọn/xác minh.',
        true,
      )
      return
    }
    if (uploading) {
      const activeItem = uploadQueueRef.current
        ?.snapshot()
        .find((entry) => entry.id === item.id)
      if (activeItem?.status === 'finalizing' || item.status === 'finalizing') {
        showNotice('Ảnh đang hoàn tất. Không thể hủy ở giai đoạn này.')
        return
      }
      if (activeItem?.status === 'cancelling') return
      if (activeItem && ['queued', 'uploading'].includes(activeItem.status)) {
        uploadQueueRef.current.cancelItem(item.id)
        return
      }
      if (!uploadQueueRef.current && item.status === 'queued') {
        preCancelledIdsRef.current.add(item.id)
        setQueue((current) =>
          current.map((entry) =>
            entry.id === item.id ? { ...entry, status: 'cancelled' } : entry,
          ),
        )
        return
      }
    }
    URL.revokeObjectURL(item.previewUrl)
    previewsRef.current.delete(item.file)
    setQueue((current) => current.filter((entry) => entry.id !== item.id))
  }

  function cancelAllUploads() {
    if (uploadQueueRef.current) {
      if (!uploadQueueRef.current.cancelAll()) {
        showNotice('Đang hoàn tất ảnh. Hủy toàn bộ bị khóa.')
      }
      return
    }

    uploadRunIdRef.current += 1
    preCancelledIdsRef.current.clear()
    setQueue((current) =>
      current.map((item) =>
        item.status === 'queued' ? { ...item, status: 'cancelled' } : item,
      ),
    )
    setUploading(false)
    showNotice('Đã hủy toàn bộ ảnh chưa bắt đầu tải lên.')
  }

  async function uploadQueue() {
    if (!queue.length || uploading) return
    setUploading(true)
    showNotice('')
    const runId = ++uploadRunIdRef.current
    try {
      const { data, error } = await client.auth.getSession()
      if (error) throw error
      if (!data.session) {
        throw new Error('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')
      }
      if (runId !== uploadRunIdRef.current) return

      const jobs = queue
        .filter((item) =>
          !preCancelledIdsRef.current.has(item.id) &&
          !['cancelled', 'completed'].includes(item.status),
        )
        .map((item) => ({
          ...item,
          storagePath: item.storagePath ||
            createStoragePath(data.session.user.id, item.file.name),
          metadata: item.metadata || {
            title: item.file.name.replace(/\.[^.]+$/, ''),
            size_bytes: item.file.size,
            mime_type: item.file.type,
            width: item.dimensions.width,
            height: item.dimensions.height,
            album_id: uploadAlbum || null,
            is_public: uploadPublic,
          },
          tagNames: item.tagNames || uploadTags.split(','),
        }))
      preCancelledIdsRef.current.clear()
      const manager = createUploadQueue(jobs, {
        upload: (item, { signal, onProgress }) =>
          uploadFileWithProgress({
            client,
            file: item.file,
            storagePath: item.storagePath,
            supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
            anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
            signal,
            onProgress,
          }),
        async verifyUploaded(_item, storagePath) {
          const { data: exists, error: verifyError } = await client.storage
            .from(PHOTO_BUCKET)
            .exists(storagePath)
          if (verifyError) throw verifyError
          return exists
        },
        saveMetadata: async (item, storagePath) => {
          const photoId = await insertUploadedPhoto(
            client,
            item.metadata,
            storagePath,
          )
          if (item.tagNames.some((name) => name.trim())) {
            await setPhotoTags(client, photoId, item.tagNames)
          }
        },
        async cleanupObject(_item, storagePath) {
          const { error: cleanupError } = await client.storage
            .from(PHOTO_BUCKET)
            .remove([storagePath])
          if (cleanupError) throw cleanupError
        },
        onChange(nextJobs) {
          if (runId !== uploadRunIdRef.current) return
          const byId = new Map(nextJobs.map((job) => [job.id, job]))
          setQueue((current) =>
            current.map((item) => byId.get(item.id) || item),
          )
        },
      })
      uploadQueueRef.current = manager
      const result = await manager.run()
      if (runId !== uploadRunIdRef.current) return

      const completedIds = new Set(
        result.filter((item) => item.status === 'completed').map((item) => item.id),
      )
      for (const item of queue) {
        if (!completedIds.has(item.id)) continue
        previewsRef.current.delete(item.file)
        URL.revokeObjectURL(item.previewUrl)
      }
      if (completedIds.size) {
        setQueue((current) => current.filter((item) => !completedIds.has(item.id)))
        const failedCount = result.filter((item) => item.status === 'failed').length
        showNotice(
          failedCount
            ? `Đã hoàn tất ${completedIds.size} ảnh; ${failedCount} ảnh chưa hoàn tất. Xem hàng đợi để xử lý tiếp.`
            : `Đã tải lên ${completedIds.size} ảnh.`,
          failedCount > 0,
        )
        try {
          await reload()
        } catch (cause) {
          showNotice(
            `Đã tải ảnh lên nhưng không làm mới được danh sách: ${cause.message}`,
            true,
          )
        }
      } else if (result.some((item) => item.status === 'failed')) {
        showNotice('Một số ảnh tải lên thất bại. Xem thông tin lỗi trong hàng đợi.', true)
      } else if (result.some((item) => item.status === 'cancelled')) {
        showNotice('Đã hủy các ảnh chưa hoàn tất.')
      }

    } catch (cause) {
      showNotice(cause.message || 'Không thể tải ảnh lên.', true)
    } finally {
      if (runId === uploadRunIdRef.current) {
        uploadQueueRef.current = null
        setUploading(false)
      }
    }
  }

  function openPhotoEditor(photo) {
    setEditPhoto(photo)
    setEditTitle(photo.title)
    setEditDescription(photo.description || '')
    setEditAlbumId(photo.album_id || '')
    setEditTags((photo.photo_tags || []).map((entry) => entry.tags?.name).filter(Boolean).join(', '))
    setEditPublic(photo.is_public)
    setEditFeatured(photo.is_featured)
  }

  async function savePhoto(event) {
    event.preventDefault()
    if (!editPhoto) return
    setSaving(true)
    let metadataSaved = false
    try {
      await updatePhoto(client, editPhoto.id, {
        title: editTitle,
        description: editDescription,
        album_id: editAlbumId,
        is_public: editPublic,
        is_featured: editFeatured,
      })
      metadataSaved = true
      await setPhotoTags(client, editPhoto.id, editTags.split(','))
      setEditPhoto(null)
      showNotice('Đã lưu thay đổi ảnh.')
      try {
        await reload()
      } catch (cause) {
        showNotice(
          `Đã lưu thay đổi ảnh nhưng không làm mới được danh sách: ${cause.message}`,
          true,
        )
      }
    } catch (cause) {
      showNotice(
        metadataSaved
          ? `Thông tin ảnh đã lưu nhưng tags chưa được xác nhận. Hãy thử lưu lại để đồng bộ tags: ${cause.message}`
          : cause.message || 'Không thể lưu thay đổi ảnh.',
        true,
      )
      if (metadataSaved) {
        try {
          await reload()
        } catch (reloadError) {
          showNotice(
            `Thông tin ảnh đã lưu; tags chưa được xác nhận. Không thể làm mới danh sách: ${reloadError.message}`,
            true,
          )
        }
      }
    } finally {
      setSaving(false)
    }
  }

  async function saveAlbum(event) {
    event.preventDefault()
    if (!editAlbum) return
    setSaving(true)
    await runAction(
      () => updateAlbum(client, editAlbum.id, editTitle, editDescription),
      'Đã cập nhật album.',
    )
    setSaving(false)
    setEditAlbum(null)
  }

  async function submitNewAlbum(event) {
    event.preventDefault()
    setSaving(true)
    await runAction(
      async () => {
        await createAlbum(client, albumTitle, albumDescription)
        setAlbumTitle('')
        setAlbumDescription('')
      },
      'Đã tạo album.',
    )
    setSaving(false)
  }

  function askDelete(title, description, actionLabel, action) {
    setConfirmAction({ title, description, actionLabel, action })
  }

  async function executeConfirmedAction() {
    if (!confirmAction) return
    setConfirmLoading(true)
    await runAction(confirmAction.action, 'Đã hoàn tất thao tác.')
    setConfirmLoading(false)
    setConfirmAction(null)
  }

  const albumOptions = [
    { value: '', label: 'Không thuộc album' },
    ...albums.map(({ id, title }) => ({ value: id, label: title })),
  ]
  const visiblePageError = clientError || pageError
  const isLoading = loading && !clientError
  const usedBytes = photos.reduce((sum, photo) => sum + (photo.size_bytes || 0), 0)
  const isFinalizing = queue.some((item) => item.status === 'finalizing')
  const photoColumns = [
    {
      key: 'preview',
      header: 'Ảnh',
      renderCell: (photo) => (
        <PhotoImage
          alt=""
          className="admin-photo-thumb"
          client={client}
          loading="lazy"
          storagePath={photo.storage_path}
        />
      ),
    },
    {
      key: 'title',
      header: 'Tên và ngày',
      renderCell: (photo) => (
        <section>
          <Text weight="semibold">{photo.title}</Text>
          <Text as="p" color="secondary">
            {formatDate(photo.created_at)} · {formatFileSize(photo.size_bytes)}
          </Text>
        </section>
      ),
    },
    {
      key: 'album',
      header: 'Album',
      renderCell: (photo) =>
        albums.find((album) => album.id === photo.album_id)?.title || '—',
    },
    {
      key: 'tags',
      header: 'Tags',
      renderCell: (photo) =>
        (photo.photo_tags || [])
          .map((entry) => entry.tags?.name)
          .filter(Boolean)
          .join(', ') || '—',
    },
    {
      key: 'status',
      header: 'Trạng thái',
      renderCell: (photo) => (
        <section className="admin-statuses">
          <Badge
            label={photo.is_public ? 'Công khai' : 'Ẩn khỏi thư viện'}
            variant={photo.is_public ? 'success' : 'neutral'}
          />
          {photo.is_featured ? <Badge label="Nổi bật" variant="info" /> : null}
        </section>
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      renderCell: (photo) => (
        <nav aria-label={`Thao tác với ${photo.title}`} className="admin-row-actions">
          <Button
            label="Xem đầy đủ"
            onClick={() => {
              const photoIndex = photos.findIndex((entry) => entry.id === photo.id)
              if (photoIndex >= 0) void photoLightbox.open(photoIndex)
            }}
            size="sm"
            variant="secondary"
          />
          <Button
            label="Sửa"
            onClick={() => openPhotoEditor(photo)}
            size="sm"
            variant="secondary"
          />
          {photo.album_id ? (
            <Button
              label="Đặt làm bìa"
              onClick={() =>
                void runAction(
                  () => setAlbumCover(client, photo.album_id, photo.id),
                  'Đã đặt ảnh bìa album.',
                )
              }
              size="sm"
              variant="secondary"
            />
          ) : null}
          <Button
            label="Xóa"
            onClick={() =>
              askDelete(
                'Xóa ảnh này?',
                `Ảnh “${photo.title}” và tệp trong Storage sẽ bị xóa vĩnh viễn.`,
                'Xóa ảnh',
                () => deletePhotoAndObject(client, photo),
              )
            }
            size="sm"
            variant="destructive"
          />
        </nav>
      ),
    },
  ]

  if (isLoading) {
    return <LoadState isLoading message="Đang kiểm tra quyền quản trị…" />
  }
  if (visiblePageError) {
    return <LoadState isError message={visiblePageError} />
  }
  if (!authorized) {
    return (
      <Section className="page-content admin-denied" padding={0}>
        <LoadState
          isError
          message="Bạn cần đăng nhập bằng tài khoản quản trị để tiếp tục."
        />
        <Button href="login.html" label="Đăng nhập quản trị" variant="primary" />
      </Section>
    )
  }

  return (
    <Section className="page-content admin-page" padding={0}>
      <header className="admin-heading">
        <section>
          <Text color="accent" type="label">
            Không gian của bạn
          </Text>
          <Heading level={1}>Quản trị</Heading>
          <Text as="p" color="secondary">
            Quản lý ảnh, album và nội dung thư viện.
          </Text>
        </section>
        <Button
          href="login.html"
          label="Đăng xuất"
          onClick={async (event) => {
            event.preventDefault()
            const { error } = await client.auth.signOut()
            if (error) {
              showNotice(error.message, true)
              return
            }
            window.location.assign('index.html')
          }}
          variant="secondary"
        />
      </header>
      {notice ? (
        <Text
          as="p"
          color={noticeIsError ? 'primary' : 'secondary'}
          role={noticeIsError ? 'alert' : 'status'}
        >
          {notice}
        </Text>
      ) : null}
      <Grid className="admin-stats" columns={{ minWidth: 180, max: 4 }} gap={3}>
        {[
          ['Ảnh gần nhất', photos.length >= 500 ? '500+' : photos.length],
          ['Album', albums.length],
          ['Tags', tags.length],
          ['Dung lượng ảnh đã tải', formatFileSize(usedBytes)],
        ].map(([label, value]) => (
          <Card className="admin-stat" key={label} padding={3}>
            <Text as="p" color="secondary">{label}</Text>
            <Heading level={2}>{value}</Heading>
          </Card>
        ))}
      </Grid>
      <Section className="admin-section" padding={0}>
        <header className="section-heading">
          <section>
            <Text color="accent" type="label">Thêm vào bộ sưu tập</Text>
            <Heading level={2}>Tải ảnh lên</Heading>
          </section>
        </header>
        <Selector
          label="Album"
          onChange={(value) => setUploadAlbum(value || '')}
          options={albumOptions}
          value={uploadAlbum}
        />
        <Selector
          isDisabled={uploading}
          label="Hiển thị trong thư viện"
          onChange={(value) => setUploadPublic(value === 'public')}
          options={[
            { value: 'public', label: 'Công khai trong thư viện' },
            {
              value: 'hidden',
              label: 'Ẩn khỏi thư viện (Storage vẫn công khai)',
            },
          ]}
          value={uploadPublic ? 'public' : 'hidden'}
        />
        <Text as="p" color="secondary">
          Thiết lập này chỉ kiểm soát hiển thị trong ứng dụng. Bucket Storage hiện vẫn công khai, nên không dùng tùy chọn ẩn cho ảnh nhạy cảm.
        </Text>
        <TextInput
          label="Tags"
          onChange={setUploadTags}
          placeholder="Tags, cách nhau bằng dấu phẩy"
          value={uploadTags}
        />
        <FileInput
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          description="JPG, PNG hoặc WebP; tối đa 10 MB mỗi ảnh."
          isDisabled={uploading}
          isMultiple
          label="Chọn hoặc kéo thả ảnh"
          maxSize={MAX_PHOTO_SIZE_BYTES}
          mode="dropzone"
          onChange={addFiles}
          value={queue.map((item) => item.file)}
        />
        {queue.length ? (
          <List className="upload-queue" hasDividers>
            {queue.map((item) => (
              <ListItem
                align="start"
                itemKey={item.id}
                key={item.id}
                label={
                  <Text weight="semibold">{item.file.name}</Text>
                }
                description={
                  <section>
                    <Text as="p" color={item.error ? 'primary' : 'secondary'}>
                      {item.error || (
                        item.cleanupPending
                          ? 'Cần dọn object Storage trước khi bỏ mục này.'
                          : item.uploadStatusUnknown
                            ? 'Chưa xác minh được object Storage; hãy thử lại để kiểm tra.'
                            : item.storageUploaded && item.status !== 'completed'
                              ? 'Tệp đã tải lên; cần hoàn tất metadata.'
                              : `${formatFileSize(item.file.size)} · ${uploadStatusLabels[item.status] || item.status}`
                      )}
                    </Text>
                    {['uploading', 'cancelling'].includes(item.status) ? (
                      <ProgressBar
                        hasValueLabel
                        isLabelHidden
                        label={`Tải lên ${item.file.name}`}
                        value={item.progress}
                      />
                    ) : null}
                  </section>
                }
                startContent={
                  <img
                    alt=""
                    className="upload-preview"
                    src={item.previewUrl}
                  />
                }
                endContent={
                  <Button
                    isDisabled={
                      item.status === 'finalizing' ||
                      item.status === 'cancelling' ||
                      (!uploading && (
                        item.storageUploaded ||
                        item.cleanupPending ||
                        item.uploadStatusUnknown
                      ))
                    }
                    label={uploading && ['queued', 'uploading'].includes(item.status) ? 'Hủy' : 'Bỏ'}
                    onClick={() => removeQueued(item)}
                    size="sm"
                    variant="secondary"
                  />
                }
              />
            ))}
          </List>
        ) : null}
        {isFinalizing ? (
          <Text as="p" role="status">
            Đang hoàn tất ảnh. Các thao tác hủy tạm thời bị khóa để tránh thiếu metadata.
          </Text>
        ) : null}
        {pendingStorageCleanup.length ? (
          <Section aria-label="Object Storage cần dọn" className="admin-cleanup" padding={0}>
            <Heading level={3}>Object Storage cần dọn</Heading>
            <Text as="p" role="alert">
              Metadata đã xóa nhưng object chưa được xác nhận đã xóa. Thử lại bên dưới; nếu rời trang trước khi thành công, cần đối soát thủ công trong Storage.
            </Text>
            <List hasDividers>
              {pendingStorageCleanup.map((item) => (
                <ListItem
                  itemKey={item.storagePath}
                  key={item.storagePath}
                  label={<Text weight="semibold">{item.title}</Text>}
                  description={<Text as="p" color="secondary">{item.storagePath}</Text>}
                  endContent={
                    <Button
                      label="Thử dọn lại"
                      onClick={() => void retryStorageCleanup(item)}
                      size="sm"
                      variant="secondary"
                    />
                  }
                />
              ))}
            </List>
          </Section>
        ) : null}
        {uploading ? (
          <Button
            isDisabled={isFinalizing}
            label="Hủy toàn bộ"
            onClick={cancelAllUploads}
            variant="secondary"
          />
        ) : null}
        <Button
          isDisabled={!queue.length || uploading}
          isLoading={uploading}
          label="Tải lên"
          onClick={uploadQueue}
          variant="primary"
        />
      </Section>
      <Section className="admin-section" padding={0}>
        <header className="section-heading">
          <section>
            <Text color="accent" type="label">Thư viện</Text>
            <Heading level={2}>Ảnh</Heading>
          </section>
          <Text color="secondary">
            {photos.length >= 500
              ? 'Đang hiển thị 500 ảnh mới nhất.'
              : `${photos.length} ảnh`}
          </Text>
        </header>
        <Text as="p" color="secondary">
          Trạng thái ẩn chỉ giới hạn ảnh khỏi các trang công khai trong ứng dụng; object vẫn có thể truy cập trực tiếp khi bucket Storage còn public.
        </Text>
        <Section className="admin-table" padding={0}>
          <Table
            columns={photoColumns}
            data={photos}
            emptyState={<Text>Chưa có ảnh. Hãy tải ảnh lên ở phía trên.</Text>}
            hasHover
            idKey="id"
            textOverflow="wrap"
          />
        </Section>
        {photoLightbox.error ? (
          <Section aria-label="Lỗi xem ảnh" padding={0}>
            <Text as="p" role="alert">{photoLightbox.error}</Text>
            <Button
              label="Thử tạo lại liên kết ảnh"
              onClick={() => void photoLightbox.retry()}
              variant="secondary"
            />
          </Section>
        ) : null}
        {photoLightbox.lightbox.element}
      </Section>
      <Section className="admin-section" padding={0}>
        <header className="section-heading">
          <section>
            <Text color="accent" type="label">Sắp xếp</Text>
            <Heading level={2}>Album</Heading>
          </section>
        </header>
        <form className="album-create-form" onSubmit={submitNewAlbum}>
          <TextInput
            isRequired
            label="Tên album"
            onChange={setAlbumTitle}
            value={albumTitle}
          />
          <TextArea
            label="Mô tả album"
            onChange={setAlbumDescription}
            value={albumDescription}
          />
          <Button
            isDisabled={saving}
            isLoading={saving}
            label="Tạo album"
            type="submit"
            variant="primary"
          />
        </form>
        <List hasDividers>
          {albums.map((album) => (
            <ListItem
              align="start"
              itemKey={album.id}
              key={album.id}
              label={<Text weight="semibold">{album.title}</Text>}
              description={
                <Text as="p" color="secondary">
                  {photos.filter((photo) => photo.album_id === album.id).length} ảnh
                  {album.description ? ` · ${album.description}` : ''}
                </Text>
              }
              endContent={
                <nav aria-label={`Thao tác với album ${album.title}`} className="admin-row-actions">
                  <Button
                    label="Sửa"
                    onClick={() => {
                      setEditAlbum(album)
                      setEditTitle(album.title)
                      setEditDescription(album.description || '')
                    }}
                    size="sm"
                    variant="secondary"
                  />
                  <Button
                    label="Xóa"
                    onClick={() =>
                      askDelete(
                        'Xóa album này?',
                        'Ảnh bên trong album vẫn được giữ lại.',
                        'Xóa album',
                        () => deleteAlbum(client, album.id),
                      )
                    }
                    size="sm"
                    variant="destructive"
                  />
                </nav>
              }
            />
          ))}
          {!albums.length ? <ListItem label="Chưa có album." /> : null}
        </List>
      </Section>
      <Section className="admin-section" padding={0}>
        <header className="section-heading">
          <section>
            <Text color="accent" type="label">Phân loại</Text>
            <Heading level={2}>Tags</Heading>
          </section>
        </header>
        <List hasDividers>
          {tags.map((tag) => (
            <ListItem
              itemKey={tag.id}
              key={tag.id}
              label={`#${tag.name}`}
              description={`${tag.photo_tags?.[0]?.count || 0} ảnh`}
              endContent={
                <Button
                  label="Xóa"
                  onClick={() =>
                    askDelete(
                      'Xóa tag này?',
                      'Tag sẽ bị gỡ khỏi tất cả ảnh.',
                      'Xóa tag',
                      () => deleteTag(client, tag.id),
                    )
                  }
                  size="sm"
                  variant="destructive"
                />
              }
            />
          ))}
          {!tags.length ? (
            <ListItem label="Chưa có tag. Thêm tags khi tải ảnh lên hoặc sửa ảnh." />
          ) : null}
        </List>
      </Section>
      <Dialog
        isOpen={Boolean(editPhoto)}
        onOpenChange={(open) => {
          if (!open) setEditPhoto(null)
        }}
        padding={4}
        purpose="form"
      >
        {editPhoto ? (
          <form className="admin-edit-form" onSubmit={savePhoto}>
            <Heading level={2}>Sửa ảnh</Heading>
            <TextInput label="Tên" onChange={setEditTitle} value={editTitle} />
            <TextArea
              label="Mô tả"
              onChange={setEditDescription}
              value={editDescription}
            />
            <Selector
              label="Album"
              onChange={(value) => setEditAlbumId(value || '')}
              options={albumOptions}
              value={editAlbumId}
            />
            <TextInput
              label="Tags"
              onChange={setEditTags}
              placeholder="du-lich, bien"
              value={editTags}
            />
            <CheckboxInput
              label="Công khai"
              onChange={setEditPublic}
              value={editPublic}
            />
            <CheckboxInput
              label="Ảnh nổi bật trên trang chủ"
              onChange={setEditFeatured}
              value={editFeatured}
            />
            <Button
              isDisabled={saving}
              isLoading={saving}
              label="Lưu thay đổi"
              type="submit"
              variant="primary"
            />
          </form>
        ) : null}
      </Dialog>
      <Dialog
        isOpen={Boolean(editAlbum)}
        onOpenChange={(open) => {
          if (!open) setEditAlbum(null)
        }}
        padding={4}
        purpose="form"
      >
        {editAlbum ? (
          <form className="admin-edit-form" onSubmit={saveAlbum}>
            <Heading level={2}>Sửa album</Heading>
            <TextInput
              isRequired
              label="Tên album"
              onChange={setEditTitle}
              value={editTitle}
            />
            <TextArea
              label="Mô tả"
              onChange={setEditDescription}
              value={editDescription}
            />
            <Button
              isDisabled={saving}
              isLoading={saving}
              label="Lưu thay đổi"
              type="submit"
              variant="primary"
            />
          </form>
        ) : null}
      </Dialog>
      {confirmAction ? (
        <AlertDialog
          actionLabel={confirmAction.actionLabel}
          cancelLabel="Hủy"
          description={confirmAction.description}
          isActionLoading={confirmLoading}
          isOpen
          onAction={executeConfirmedAction}
          onOpenChange={(open) => {
            if (!open) setConfirmAction(null)
          }}
          title={confirmAction.title}
          actionVariant="destructive"
        />
      ) : null}
    </Section>
  )
}

export default AdminPage
