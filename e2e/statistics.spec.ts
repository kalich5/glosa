// Statistics: strings reused from the translation memory count towards the monthly overview on the server (Server tab).
import { expect, test } from '@playwright/test'
import { connectServer, fixture, launch, startServer, wporgMock, type App, type Mock, type Server } from './helpers'

test('My server mode: reuse from the memory shows in the statistics', async () => {
  let wporg: Mock | undefined
  let server: Server | undefined
  let app: App | undefined
  try {
    wporg = await wporgMock()
    server = await startServer({ GLOSA_WPORG_URL: wporg.url })
    app = await launch({})
    const { page } = app
    await connectServer(page, server)

    // New translation from a template: "Save Changes" is reused from WordPress.org.
    await app.app.evaluate(({ BrowserWindow }, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-request', p), fixture('ukazka.pot'))
    const dlg = page.getByRole('dialog')
    await dlg.getByRole('button', { name: 'Vytvořit a převzít překlady' }).click()
    await expect(dlg).toContainText('Převzato 1 z 3 řetězců')
    await dlg.getByRole('button', { name: 'Projít ručně' }).click()

    await expect.poll(async () => (await server!.api<{ memory: number }>('/api/usage')).memory).toBe(1)
    await page.getByRole('button', { name: 'Můj server' }).click()
    await page.getByRole('button', { name: 'Obnovit', exact: true }).click()
    const row = page.getByRole('row', { name: /Paměť překladů/ })
    await expect(row).toContainText('1')
    await expect(row).toContainText('zdarma')
  } finally {
    await app?.app.close()
    await server?.stop()
    await wporg?.close()
  }
})
