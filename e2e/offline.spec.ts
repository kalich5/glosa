// Offline queue (S3): without the server a save is queued and sent once the connection is back.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { connectServer, fixture, launch, startServer, type App, type Server } from './helpers'

test('My server mode: an offline save waits in the queue and is sent after reconnecting', async () => {
  let server: Server | undefined
  let app: App | undefined
  try {
    server = await startServer({})
    const file = fixture('ukazka-cs_CZ.po')
    app = await launch({ file })
    const { page } = app
    await connectServer(page, server)
    const rail = page.getByRole('button', { name: 'Můj server' })

    await server.stop()
    await page.getByRole('button', { name: 'Editor' }).click()
    await page.getByRole('listbox', { name: 'Řetězce' }).getByText('Welcome to %s').click()
    await page.getByRole('textbox', { name: 'Překlad', exact: true }).fill('Vítejte v %s')
    await page.keyboard.press('ControlOrMeta+s')
    // The file is saved even without the server; the translation memory and the log record wait in the queue.
    await expect.poll(() => readFileSync(file, 'utf8')).toContain('msgstr "Vítejte v %s"')
    await expect(rail).toHaveAttribute('title', /Server je nedostupný/)
    await rail.click()
    await expect(page.getByText('Server je nedostupný – pracujete s místní kopií')).toBeVisible()
    await expect(page.locator('.kv', { hasText: 'Čeká na odeslání' })).toContainText('2 položky')

    await server.start()
    await page.getByRole('button', { name: 'Synchronizovat' }).click()
    await expect(page.locator('.kv', { hasText: 'Čeká na odeslání' })).toContainText('nic')
    await expect(rail).toHaveAttribute('title', /Server je dostupný/)

    const m = await server.api<{ tm: { id: string; count: number }[] }>('/api/sync/manifest')
    expect(m.tm.find((s) => s.id === 'own-ukazka')?.count).toBe(2)
    const logs = await server.api<{ type: string; file?: string }[]>('/api/logs?type=save')
    expect(logs.map((l) => l.file)).toContain('ukazka-cs_CZ.po')
  } finally {
    await app?.app.close()
    await server?.stop()
  }
})
