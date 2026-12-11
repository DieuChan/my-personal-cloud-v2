export function createUploadQueue(items, {
  upload,
  saveMetadata,
  cleanupObject,
  verifyUploaded,
  onChange = () => {},
}) {
  if (typeof upload !== 'function' ||
      typeof saveMetadata !== 'function' ||
      typeof cleanupObject !== 'function') {
    throw new TypeError('Upload queue requires upload, saveMetadata, and cleanupObject handlers.')
  }

  const jobs = items.map((item) => ({
    ...item,
    status: 'queued',
    progress: item.progress || 0,
    error: item.error || '',
    storageUploaded: Boolean(item.storageUploaded),
    cleanupPending: Boolean(item.cleanupPending),
    uploadStatusUnknown: Boolean(item.uploadStatusUnknown),
    cancelRequested: false,
    controller: null,
  }))
  let stopped = false
  let acceptingUpdates = true
  let runPromise = null

  function snapshot() {
    return jobs.map((job) => {
      const copy = { ...job }
      delete copy.cancelRequested
      delete copy.controller
      return copy
    })
  }

  function notify() {
    if (acceptingUpdates) onChange(snapshot())
  }

  async function cleanup(job) {
    await cleanupObject(job, job.storagePath)
  }

  function setFailure(job, message) {
    job.status = 'failed'
    job.error = message
    notify()
  }

  async function finishCancellation(job, cause) {
    if (!job.storageUploaded && cause?.uploadStarted === false) {
      job.status = 'cancelled'
      return
    }

    job.storageUploaded = true
    job.cleanupPending = true
    try {
      await cleanup(job)
      job.storageUploaded = false
      job.cleanupPending = false
      job.uploadStatusUnknown = false
      job.status = 'cancelled'
    } catch (cleanupError) {
      setFailure(
        job,
        `${cause?.message || 'Đã hủy tải lên.'} Không thể dọn tệp Storage: ${cleanupError.message}`,
      )
    }
  }

  async function process(job) {
    if (stopped || job.status === 'cancelled') return

    if (job.cleanupPending) {
      job.status = 'uploading'
      job.error = ''
      notify()
      try {
        await cleanup(job)
        job.storageUploaded = false
        job.cleanupPending = false
        job.uploadStatusUnknown = false
        job.status = 'cancelled'
      } catch (cause) {
        setFailure(job, `Không thể dọn tệp Storage sau khi hủy: ${cause.message}`)
      }
      notify()
      return
    }

    const controller = new AbortController()
    job.controller = controller
    job.status = 'uploading'
    job.error = ''
    notify()

    try {
      if (job.uploadStatusUnknown) {
        if (typeof verifyUploaded !== 'function') {
          throw new Error('Không thể xác minh trạng thái tệp trong Storage.')
        }
        try {
          job.storageUploaded = Boolean(await verifyUploaded(job, job.storagePath))
          job.uploadStatusUnknown = false
        } catch (cause) {
          job.uploadStatusUnknown = true
          throw new Error(
            `Không thể xác minh trạng thái tệp trong Storage: ${cause.message}`,
            { cause },
          )
        }
      }

      if (!job.storageUploaded) {
        try {
          await upload(job, {
            signal: controller.signal,
            onProgress(progress) {
              if (job.status !== 'uploading' || controller.signal.aborted) return
              job.progress = progress
              notify()
            },
          })
          job.storageUploaded = true
        } catch (cause) {
          if (
            controller.signal.aborted ||
            job.cancelRequested ||
            stopped ||
            cause?.name === 'AbortError'
          ) {
            await finishCancellation(job, cause)
            job.controller = null
            notify()
            return
          }

          if (cause?.uploadStatusUnknown) {
            try {
              if (typeof verifyUploaded !== 'function') {
                throw new Error('Không có bộ xác minh Storage.', { cause })
              }
              job.storageUploaded = Boolean(
                await verifyUploaded(job, job.storagePath),
              )
              job.uploadStatusUnknown = false
            } catch (verifyError) {
              job.uploadStatusUnknown = true
              throw new Error(
                `${cause.message} Không thể xác minh object trong Storage: ${verifyError.message}`,
                { cause: verifyError },
              )
            }
            if (!job.storageUploaded) {
              job.controller = null
              setFailure(job, cause.message || 'Tải ảnh thất bại.')
              return
            }
          } else {
            throw cause
          }
        }
      }
    } catch (cause) {
      if (controller.signal.aborted || job.cancelRequested || stopped) {
        await finishCancellation(job, cause)
      } else {
        setFailure(job, cause?.message || 'Tải ảnh thất bại.')
      }
      job.controller = null
      notify()
      return
    }

    if (job.cancelRequested || stopped || controller.signal.aborted) {
      await finishCancellation(job)
      job.controller = null
      notify()
      return
    }

    job.status = 'finalizing'
    notify()
    try {
      await saveMetadata(job, job.storagePath)
      job.status = 'completed'
      job.error = ''
    } catch (cause) {
      job.status = 'failed'
      job.error = cause?.message || 'Không thể lưu thông tin ảnh.'
    } finally {
      job.controller = null
      notify()
    }
  }

  function cancelItem(id) {
    const job = jobs.find((entry) => entry.id === id)
    if (!job || ['finalizing', 'completed', 'failed', 'cancelled', 'cancelling'].includes(job.status)) {
      return false
    }
    if (
      job.status === 'queued' &&
      (job.storageUploaded || job.cleanupPending || job.uploadStatusUnknown)
    ) {
      return false
    }

    job.cancelRequested = true
    if (job.status === 'queued') {
      job.status = 'cancelled'
      notify()
      return true
    }

    job.status = 'cancelling'
    job.controller?.abort()
    notify()
    return true
  }

  function cancelAll() {
    if (jobs.some((job) => job.status === 'finalizing')) return false
    stopped = true
    for (const job of jobs) {
      if (
        job.status === 'queued' &&
        !job.storageUploaded &&
        !job.cleanupPending &&
        !job.uploadStatusUnknown
      ) {
        job.cancelRequested = true
        job.status = 'cancelled'
      } else if (job.status === 'uploading') {
        job.cancelRequested = true
        job.status = 'cancelling'
        job.controller?.abort()
      }
    }
    notify()
    return true
  }

  function stop() {
    acceptingUpdates = false
    stopped = true
    for (const job of jobs) {
      if (
        job.status === 'queued' &&
        !job.storageUploaded &&
        !job.cleanupPending &&
        !job.uploadStatusUnknown
      ) {
        job.cancelRequested = true
        job.status = 'cancelled'
      } else if (job.status === 'uploading') {
        job.cancelRequested = true
        job.status = 'cancelling'
        job.controller?.abort()
      }
    }
  }

  function run() {
    if (runPromise) return runPromise
    runPromise = (async () => {
      for (const job of jobs) {
        if (stopped) break
        if (job.status !== 'queued') continue
        await process(job)
      }
      return snapshot()
    })()
    return runPromise
  }

  return { cancelAll, cancelItem, run, snapshot, stop }
}
