import assert from 'node:assert/strict'
import test from 'node:test'
import { createUploadQueue } from './upload-queue.js'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function createQueue(items, overrides = {}) {
  const calls = { upload: [], save: [], cleanup: [] }
  const queue = createUploadQueue(items, {
    upload: async (item) => calls.upload.push(item.id),
    saveMetadata: async (item) => calls.save.push(item.id),
    cleanupObject: async (item) => calls.cleanup.push(item.id),
    onChange() {},
    ...overrides,
  })
  return { queue, calls }
}

test('cancelled waiting items are skipped while other queued items continue', async () => {
  const started = deferred()
  const finishUpload = deferred()
  const { queue, calls } = createQueue(
    [
      { id: 'active', storagePath: 'u/a.jpg' },
      { id: 'waiting', storagePath: 'u/b.jpg' },
      { id: 'next', storagePath: 'u/c.jpg' },
    ],
    {
      upload: async (item) => {
        calls.upload.push(item.id)
        if (item.id === 'active') {
          started.resolve()
          await finishUpload.promise
        }
      },
    },
  )

  const run = queue.run()
  await started.promise
  assert.equal(queue.cancelItem('waiting'), true)
  finishUpload.resolve()
  await run

  assert.deepEqual(calls.upload, ['active', 'next'])
  assert.deepEqual(calls.save, ['active', 'next'])
  assert.equal(queue.snapshot().find((item) => item.id === 'waiting').status, 'cancelled')
})

test('cancelling an active upload aborts and cleans its object without saving metadata', async () => {
  const started = deferred()
  const { queue, calls } = createQueue(
    [{ id: 'active', storagePath: 'u/a.jpg' }],
    {
      upload: (item, { signal }) => {
        calls.upload.push(item.id)
        started.resolve()
        return new Promise((resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          )
        })
      },
    },
  )

  const run = queue.run()
  await started.promise
  assert.equal(queue.cancelItem('active'), true)
  await run

  assert.deepEqual(calls.save, [])
  assert.deepEqual(calls.cleanup, ['active'])
  assert.equal(queue.snapshot()[0].status, 'cancelled')
})

test('cancelling before the storage request starts does not attempt object cleanup', async () => {
  const started = deferred()
  const { queue, calls } = createQueue(
    [{ id: 'active', storagePath: 'u/a.jpg' }],
    {
      upload: (item, { signal }) => {
        started.resolve()
        return new Promise((resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => {
              const error = new DOMException('Aborted', 'AbortError')
              error.uploadStarted = false
              reject(error)
            },
            { once: true },
          )
        })
      },
    },
  )

  const run = queue.run()
  await started.promise
  assert.equal(queue.cancelItem('active'), true)
  await run

  assert.deepEqual(calls.cleanup, [])
  assert.deepEqual(calls.save, [])
  assert.equal(queue.snapshot()[0].status, 'cancelled')
})

test('cancellation after upload resolution but before finalizing prevents metadata writes', async () => {
  const started = deferred()
  const finishUpload = deferred()
  const { queue, calls } = createQueue(
    [{ id: 'active', storagePath: 'u/a.jpg' }],
    {
      upload: async (item) => {
        calls.upload.push(item.id)
        started.resolve()
        await finishUpload.promise
      },
    },
  )

  const run = queue.run()
  await started.promise
  finishUpload.resolve()
  assert.equal(queue.cancelItem('active'), true)
  await run

  assert.deepEqual(calls.save, [])
  assert.deepEqual(calls.cleanup, ['active'])
})

test('cancelling the batch aborts the active item and skips all remaining items', async () => {
  const started = deferred()
  const { queue, calls } = createQueue(
    [
      { id: 'active', storagePath: 'u/a.jpg' },
      { id: 'waiting', storagePath: 'u/b.jpg' },
    ],
    {
      upload: (item, { signal }) => {
        calls.upload.push(item.id)
        started.resolve()
        return new Promise((resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          )
        })
      },
    },
  )

  const run = queue.run()
  await started.promise
  assert.equal(queue.cancelAll(), true)
  await run

  assert.deepEqual(calls.upload, ['active'])
  assert.deepEqual(calls.save, [])
  assert.deepEqual(calls.cleanup, ['active'])
  assert.deepEqual(queue.snapshot().map((item) => item.status), ['cancelled', 'cancelled'])
})

test('finalizing jobs cannot be cancelled and save metadata exactly once', async () => {
  const finalizing = deferred()
  const started = deferred()
  const { queue, calls } = createQueue(
    [{ id: 'active', storagePath: 'u/a.jpg' }],
    {
      saveMetadata: async (item) => {
        calls.save.push(item.id)
        started.resolve()
        await finalizing.promise
      },
      onChange(items) {
        if (items.some((item) => item.status === 'finalizing')) started.resolve()
      },
    },
  )

  const run = queue.run()
  await started.promise
  assert.equal(queue.cancelItem('active'), false)
  assert.equal(queue.cancelAll(), false)
  finalizing.resolve()
  await run

  assert.deepEqual(calls.save, ['active'])
  assert.equal(queue.snapshot()[0].status, 'completed')
})

test('ordinary upload errors remain failures and do not masquerade as cancellation', async () => {
  const { queue, calls } = createQueue(
    [
      { id: 'bad', storagePath: 'u/a.jpg' },
      { id: 'good', storagePath: 'u/b.jpg' },
    ],
    {
      upload: async (item) => {
        calls.upload.push(item.id)
        if (item.id === 'bad') throw new Error('network failed')
      },
    },
  )

  await queue.run()

  assert.deepEqual(calls.upload, ['bad', 'good'])
  assert.deepEqual(calls.save, ['good'])
  assert.equal(queue.snapshot()[0].status, 'failed')
  assert.equal(queue.snapshot()[0].error, 'network failed')
  assert.equal(queue.snapshot()[1].status, 'completed')
})

test('metadata failures can be retried without uploading the object again', async () => {
  const calls = { upload: 0, save: 0, cleanup: 0 }
  const first = createUploadQueue(
    [{ id: 'photo', storagePath: 'u/photo.jpg' }],
    {
      upload: async () => {
        calls.upload += 1
      },
      saveMetadata: async () => {
        calls.save += 1
        if (calls.save === 1) throw new Error('tags failed')
      },
      cleanupObject: async () => {
        calls.cleanup += 1
      },
    },
  )

  const failed = await first.run()
  assert.equal(failed[0].status, 'failed')
  assert.equal(failed[0].storageUploaded, true)
  assert.equal(failed[0].error, 'tags failed')

  const retry = createUploadQueue(failed, {
    upload: async () => {
      calls.upload += 1
    },
    saveMetadata: async () => {
      calls.save += 1
    },
    cleanupObject: async () => {
      calls.cleanup += 1
    },
  })
  const completed = await retry.run()

  assert.equal(completed[0].status, 'completed')
  assert.deepEqual(calls, { upload: 1, save: 2, cleanup: 0 })
})

test('failed cancellation cleanup remains queued for safe cleanup retry', async () => {
  const started = deferred()
  const calls = { cleanup: 0, save: 0 }
  const queue = createUploadQueue(
    [{ id: 'photo', storagePath: 'u/photo.jpg' }],
    {
      upload: (item, { signal }) => new Promise((resolve, reject) => {
        started.resolve()
        signal.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted', 'AbortError')),
          { once: true },
        )
      }),
      saveMetadata: async () => {
        calls.save += 1
      },
      cleanupObject: async () => {
        calls.cleanup += 1
        if (calls.cleanup === 1) throw new Error('cleanup failed')
      },
    },
  )

  const firstRun = queue.run()
  await started.promise
  queue.cancelItem('photo')
  const failed = await firstRun
  assert.equal(failed[0].status, 'failed')
  assert.equal(failed[0].cleanupPending, true)
  assert.equal(failed[0].storageUploaded, true)

  const retry = createUploadQueue(failed, {
    upload: async () => assert.fail('cancel cleanup retry must not upload'),
    saveMetadata: async () => {
      calls.save += 1
    },
    cleanupObject: async () => {
      calls.cleanup += 1
    },
  })
  const cleaned = await retry.run()

  assert.equal(cleaned[0].status, 'cancelled')
  assert.equal(cleaned[0].cleanupPending, false)
  assert.equal(cleaned[0].storageUploaded, false)
  assert.equal(calls.save, 0)
})

test('a verified object after an ambiguous upload is finalized without re-upload', async () => {
  const calls = { upload: 0, verify: 0, save: 0 }
  const queue = createUploadQueue(
    [{ id: 'photo', storagePath: 'u/photo.jpg' }],
    {
      upload: async () => {
        calls.upload += 1
        const error = new Error('connection dropped')
        error.uploadStatusUnknown = true
        throw error
      },
      verifyUploaded: async () => {
        calls.verify += 1
        return true
      },
      saveMetadata: async () => {
        calls.save += 1
      },
      cleanupObject: async () => {},
    },
  )

  const result = await queue.run()

  assert.equal(result[0].status, 'completed')
  assert.equal(result[0].storageUploaded, true)
  assert.deepEqual(calls, { upload: 1, verify: 1, save: 1 })
})

test('an unverifiable upload outcome cannot be discarded or finalized', async () => {
  const error = new Error('connection dropped')
  error.uploadStatusUnknown = true
  const queue = createUploadQueue(
    [{ id: 'photo', storagePath: 'u/photo.jpg' }],
    {
      upload: async () => {
        throw error
      },
      verifyUploaded: async () => {
        throw new Error('permission denied')
      },
      saveMetadata: async () => assert.fail('unknown object must not save metadata'),
      cleanupObject: async () => {},
    },
  )

  const result = await queue.run()

  assert.equal(result[0].status, 'failed')
  assert.equal(result[0].uploadStatusUnknown, true)
  assert.equal(queue.cancelItem('photo'), false)
  assert.match(result[0].error, /permission denied/)
})

test('stopped queues do not publish callbacks from their older run', async () => {
  const started = deferred()
  const updates = []
  const { queue } = createQueue(
    [{ id: 'active', storagePath: 'u/a.jpg' }],
    {
      upload: (item, { signal }) => {
        started.resolve()
        return new Promise((resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          )
        })
      },
      onChange(items) {
        updates.push(items)
      },
    },
  )

  const run = queue.run()
  await started.promise
  queue.stop()
  const updateCountAfterStop = updates.length
  await run

  assert.equal(updates.length, updateCountAfterStop)
})
