// Unfinished work is not lost (F6, 5.3): opening from the file manager, typing while saving and during a translation.
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { deeplMock, fixture, launch, openSettings } from './helpers'

const list = (page: Page) => page.getByRole('listbox', { name: 'Řetězce' })
const field = (page: Page) => page.getByRole('textbox', { name: 'Překlad', exact: true })
const title = (page: Page) => page.locator('.file-title')

/** Double click on a file in the file manager while Glosa is already running. */
const openFromExplorer = (app: ElectronApplication, file: string) =>
  app.evaluate(({ app }, f) => void app.emit('second-instance', {}, ['glosa', f]), file)

/** Holds the reply of the main process on the given channel until release() is called. */
async function hold(app: ElectronApplication, channel: string): Promise<{ started: () => Promise<boolean>; release: () => Promise<void> }> {
  await app.evaluate(({ ipcMain }, ch) => {
    const g = globalThis as unknown as { started: boolean; release: () => void }
    const orig = (ipcMain as unknown as { _invokeHandlers: Map<string, (...a: unknown[]) => unknown> })._invokeHandlers.get(ch)!
    const gate = new Promise<void>((r) => (g.release = r))
    g.started = false
    ipcMain.removeHandler(ch)
    ipcMain.handle(ch, async (...a) => {
      g.started = true
      const out = await orig(...a)
      await gate
      return out
    })
  }, channel)
  return {
    started: () => app.evaluate(() => (globalThis as unknown as { started: boolean }).started),
    release: () => app.evaluate(() => (globalThis as unknown as { release: () => void }).release())
  }
}

test('opening from the file manager asks about unsaved changes', async () => {
  const { app, page } = await launch({ file: fixture('ukazka-cs_CZ.po') })
  const other = fixture('procenta-cs_CZ.po')
  await list(page).getByText('Welcome to %s').click()
  await field(page).fill('Vítejte v %s')

  page.once('dialog', (d) => d.dismiss())
  const asked = page.waitForEvent('dialog')
  await openFromExplorer(app, other)
  expect((await asked).message()).toContain('neuložené změny')
  await expect(title(page)).toContainText('ukazka-cs_CZ.po')
  await expect(field(page)).toHaveValue('Vítejte v %s')

  page.once('dialog', (d) => d.accept())
  await openFromExplorer(app, other)
  await expect(title(page)).toContainText('procenta-cs_CZ.po')
  await app.close()
})

test('text typed while saving stays and can be saved', async () => {
  const file = fixture('ukazka-cs_CZ.po')
  const { app, page } = await launch({ file })
  await list(page).getByText('Welcome to %s').click()
  await field(page).fill('Vítejte')
  const save = await hold(app, 'save-file')
  await page.keyboard.press('ControlOrMeta+s')
  await expect.poll(save.started).toBe(true)
  await field(page).fill('Vítejte v %s')
  await save.release()

  await expect(page.getByRole('status')).toContainText('Uloženo')
  await expect(field(page)).toHaveValue('Vítejte v %s')
  await expect(title(page)).toContainText('●')
  await page.keyboard.press('ControlOrMeta+s')
  await expect.poll(() => readFileSync(file, 'utf8')).toContain('msgstr "Vítejte v %s"')
  await expect(title(page)).not.toContainText('●')
  await app.close()
})

async function launchWithDeepl() {
  const deepl = await deeplMock()
  const { app, page } = await launch({ file: fixture('ukazka-cs_CZ.po'), env: { GLOSA_DEEPL_URL: deepl.url } })
  await openSettings(page)
  await page.getByLabel('API klíč DeepL').fill('test-klic:fx')
  await page.getByRole('button', { name: 'Uložit nastavení' }).click()
  return { app, page, deepl, button: page.getByRole('button', { name: 'DeepL', exact: true }) }
}

test('a late response of the translator does not overwrite text typed meanwhile', async () => {
  const { app, page, deepl, button } = await launchWithDeepl()
  await list(page).getByText('Welcome to %s').click()
  const mt = await hold(app, 'translate')
  await button.click()
  await expect.poll(mt.started).toBe(true)
  await field(page).fill('Vítejte v %s')
  await mt.release()
  // The translation arrived, but it is only among the suggestions.
  await expect(page.getByText('[cs] Welcome to %s').first()).toBeVisible()
  await expect(field(page)).toHaveValue('Vítejte v %s')
  await app.close()
  await deepl.close()
})

test('a late response of the translator is not written into another file opened meanwhile', async () => {
  const { app, page, deepl, button } = await launchWithDeepl()
  await list(page).getByText('dashboard').click()
  const mt = await hold(app, 'translate')
  await button.click()
  await expect.poll(mt.started).toBe(true)
  await openFromExplorer(app, fixture('procenta-cs_CZ.po'))
  await expect(title(page)).toContainText('procenta-cs_CZ.po')
  await mt.release()
  await expect(button).toBeEnabled()
  await expect(list(page)).not.toContainText('[cs]')
  await expect(title(page)).not.toContainText('●')
  await app.close()
  await deepl.close()
})
