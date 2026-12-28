// Project glossary of a plugin (G8): downloaded by slug and applied only to files of that plugin.
import { expect, test, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { connectServer, fixture, launch, startServer, wporgMock, type App, type Mock, type Server } from './helpers'

let wporg: Mock
test.beforeEach(async () => {
  wporg = await wporgMock()
})
test.afterEach(async () => wporg.close())

/** Copy of the test file for another plugin (a different text domain). */
function otherPlugin(): string {
  const src = fixture('ukazka-cs_CZ.po')
  const p = src.replace(/ukazka-cs_CZ\.po$/, 'jiny-plugin-cs_CZ.po')
  writeFileSync(p, readFileSync(src, 'utf8').replace('X-Domain: ukazka', 'X-Domain: jiny-plugin'))
  return p
}

async function downloadGlossaries(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Zdroje a AI', exact: true }).click()
  await page.locator('.tm-row', { hasText: 'Glosář WordPress.org' }).getByRole('button', { name: 'Stáhnout' }).click()
  const slug = page.getByLabel('Slug pluginu pro projektový glosář')
  await slug.fill('neexistuje')
  await page.getByRole('button', { name: 'Stáhnout glosář pluginu' }).click()
  await expect(page.getByText('Plugin „neexistuje“ nemá na translate.wordpress.org glosář pro jazyk cs.')).toBeVisible()
  await slug.fill('ukazka')
  await page.getByRole('button', { name: 'Stáhnout glosář pluginu' }).click()
  await expect(page.locator('.tm-row', { hasText: 'Plugin ukazka (cs)' })).toContainText('1 termín')
}

/** Opens a file and returns the text of the right panel for the string "Open the <strong>dashboard</strong>". */
async function termsFor(app: App, file: string): Promise<string> {
  await app.app.evaluate(({ BrowserWindow }, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-request', p), file)
  await app.page.getByRole('listbox', { name: 'Řetězce' }).getByText('dashboard').click()
  const side = app.page.getByRole('complementary', { name: 'Pomocník' })
  await expect(side).toContainText('nástěnka')
  return side.innerText()
}

async function checkScope(app: App): Promise<void> {
  const own = await termsFor(app, fixture('ukazka-cs_CZ.po'))
  expect(own).toContain('přehled')
  expect(own).toContain('Plugin ukazka (cs)')
  expect(await termsFor(app, otherPlugin())).not.toContain('přehled')
}

test('local mode: plugin glossary only for its files', async () => {
  const app = await launch({ env: { GLOSA_WPORG_URL: wporg.url } })
  await downloadGlossaries(app.page)
  await checkScope(app)
  await app.app.close()
})

test('My server mode: the server downloads the plugin glossary', async () => {
  let server: Server | undefined
  let app: App | undefined
  try {
    server = await startServer({ GLOSA_WPORG_URL: wporg.url })
    // The app does not know the address of the mock: only the server downloads the glossary.
    app = await launch()
    await connectServer(app.page, server)
    await downloadGlossaries(app.page)
    await checkScope(app)
  } finally {
    await app?.app.close()
    await server?.stop()
  }
})
