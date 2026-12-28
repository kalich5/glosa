// Backup and restore of the server data from the app (Server tab).
import { expect, test } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { connectServer, launch, startServer, tmp, wporgMock, type App, type Mock, type Server } from './helpers'

test('My server mode: download a backup and restore a deleted glossary from it', async () => {
  let wporg: Mock | undefined
  let server: Server | undefined
  let app: App | undefined
  try {
    wporg = await wporgMock()
    server = await startServer({ GLOSA_WPORG_URL: wporg.url })
    const s = server
    const send = (method: string, path: string, body?: unknown) =>
      fetch(s.url + path, { method, headers: { Authorization: `Bearer ${s.deviceKey}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
    const glossaries = async () => (await s.api<{ glossaries: { id: string }[] }>('/api/sync/manifest')).glossaries.map((g) => g.id)
    expect((await send('POST', '/api/glossary/plugin', { slug: 'ukazka', locale: 'cs' })).ok).toBe(true)

    app = await launch({})
    const { page } = app
    await connectServer(page, s)
    const file = join(tmp(), 'zaloha.json')
    const bad = join(tmp(), 'cizi.json')
    writeFileSync(bad, '{"nic": 1}')
    await app.app.evaluate(({ dialog }, f) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath: f })) as unknown as typeof dialog.showSaveDialog
    }, file)
    const stubOpen = (f: string) =>
      app!.app.evaluate(({ dialog }, f) => {
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [f] })) as unknown as typeof dialog.showOpenDialog
      }, f)
    page.on('dialog', (d) => d.accept())

    await page.getByRole('button', { name: 'Můj server' }).click()
    await page.getByRole('button', { name: 'Stáhnout zálohu…' }).click()
    await expect(page.getByText(`Záloha uložena: ${file}`)).toBeVisible()
    const backup = readFileSync(file, 'utf8')
    expect(JSON.parse(backup).glossaries.map((g: { id: string }) => g.id)).toContain('plugin-ukazka-cs')
    // Neither the device key nor its fingerprint may be in the backup.
    expect(backup).not.toContain(s.deviceKey)
    expect(backup).not.toContain('token')

    expect((await send('DELETE', '/api/glossary/sources/plugin-ukazka-cs')).ok).toBe(true)
    expect(await glossaries()).not.toContain('plugin-ukazka-cs')

    await stubOpen(bad)
    await page.getByRole('button', { name: 'Obnovit ze zálohy…' }).click()
    await expect(page.getByText('Soubor není záloha Glosy.')).toBeVisible()

    await stubOpen(file)
    await page.getByRole('button', { name: 'Obnovit ze zálohy…' }).click()
    await expect(page.getByText(/Obnoveno ze zálohy – glosáře: \d+/)).toBeVisible()
    expect(await glossaries()).toContain('plugin-ukazka-cs')
  } finally {
    await app?.app.close()
    await server?.stop()
    await wporg?.close()
  }
})
