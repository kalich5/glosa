// WordPress.org glossary (G1) and batch translation with DeepL (E8, M1) in the local mode and in the "My server" mode.
import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { deeplMock, fixture, launch, openSettings, startServer, wporgMock, type App, type Mock, type Server } from './helpers'

let deepl: Mock
let wporg: Mock
test.beforeEach(async () => {
  deepl = await deeplMock()
  wporg = await wporgMock()
})
test.afterEach(async () => {
  await deepl.close()
  await wporg.close()
})

async function downloadGlossary(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Zdroje a AI' }).click()
  const row = page.locator('.tm-row', { hasText: 'Glosář WordPress.org' })
  await row.getByRole('button', { name: 'Stáhnout' }).click()
  await expect(row).toContainText('3 termíny')
}

async function translateWithDeepl(page: Page, file: string): Promise<void> {
  await page.getByRole('button', { name: 'Editor' }).click()
  await page.getByRole('button', { name: /Přeložit zbývající/ }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByRole('radiogroup', { name: 'Překladač' }).getByText('DeepL', { exact: false }).first().click()
  await dlg.getByRole('button', { name: 'Spustit překlad' }).click()
  await dlg.getByRole('button', { name: 'Zkontrolovat výsledky' }).click()
  await page.keyboard.press('ControlOrMeta+s')
  await expect.poll(() => readFileSync(file, 'utf8')).toContain('msgstr "[cs] Welcome to %s"')
  const po = readFileSync(file, 'utf8')
  expect(po).toContain('msgstr[2] "[cs] %d items"')
  expect(po).toContain('msgstr "[cs] Open the <strong>dashboard</strong>"')
  // Placeholders go to DeepL hidden in XML tags.
  const sent = deepl.requests.find((r) => r.path.startsWith('/v2/translate'))
  expect(sent?.body).toContain('<x')
  expect(sent?.body).not.toContain('%s')
}

test('local mode: glossary and batch translation with DeepL', async () => {
  const file = fixture('ukazka-cs_CZ.po')
  const { app, page }: App = await launch({ file, env: { GLOSA_DEEPL_URL: deepl.url, GLOSA_WPORG_URL: wporg.url } })

  await openSettings(page)
  await page.getByLabel('API klíč DeepL').fill('test-klic:fx')
  await page.getByRole('button', { name: 'Uložit nastavení' }).click()

  await downloadGlossary(page)
  await translateWithDeepl(page, file)
  await app.close()
})

test('My server mode: glossary and translation through the server', async () => {
  let server: Server | undefined
  let app: App | undefined
  try {
    server = await startServer({ DEEPL_API_KEY: 'test-klic:fx', GLOSA_DEEPL_URL: deepl.url, GLOSA_WPORG_URL: wporg.url })
    const file = fixture('ukazka-cs_CZ.po')
    // The app does not know the addresses of the mocks: only the server calls DeepL and WordPress.org.
    app = await launch({ file })
    const { page } = app

    await openSettings(page)
    await page.getByRole('radio', { name: /Můj server/ }).click()
    await page.getByLabel('Adresa serveru (Cloudflare)').fill(server.url)
    await page.getByLabel('Klíč zařízení').fill(server.deviceKey)
    await page.getByRole('button', { name: 'Vyzkoušet spojení' }).click()
    await expect(page.getByText(/Spojeno přes Cloudflare · zařízení „E2E“/)).toBeVisible()
    await page.getByRole('button', { name: 'Uložit nastavení' }).click()

    await downloadGlossary(page)
    await translateWithDeepl(page, file)
  } finally {
    await app?.app.close()
    await server?.stop()
  }
})
