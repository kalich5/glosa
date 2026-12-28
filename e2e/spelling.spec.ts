// Spell checking (E9): the language follows the settings and a right click offers corrections.
import { expect, test } from '@playwright/test'
import { launch, openSettings } from './helpers'

test('spell checking: language from the settings and a menu with corrections', async () => {
  const { app, page } = await launch()
  const langs = () => app.evaluate(({ session }) => session.defaultSession.getSpellCheckerLanguages())
  // On a Mac the system detects the language itself and it cannot be set.
  const mac = process.platform === 'darwin'
  if (!mac) await expect.poll(langs).toEqual(['cs'])

  // The test cannot see a native menu: it captures what the app builds from it.
  const menu = await app.evaluate(({ Menu, webContents }) => {
    let labels: string[] = []
    Menu.buildFromTemplate = ((t: Electron.MenuItemConstructorOptions[]) => {
      labels = t.map((i) => i.label ?? i.type ?? '')
      return { popup() {} }
    }) as unknown as typeof Menu.buildFromTemplate
    const params = { dictionarySuggestions: ['překlad'], misspelledWord: 'překlda', isEditable: true, selectionText: '', editFlags: { canCut: true, canCopy: true, canPaste: true } }
    webContents.getAllWebContents()[0].emit('context-menu', {}, params)
    return labels
  })
  expect(menu).toEqual(['překlad', 'Přidat „překlda“ do slovníku', 'separator', 'Vyjmout', 'Kopírovat', 'Vložit', 'Vybrat vše'])

  // Changing the language in the settings switches the spell checker too.
  await openSettings(page)
  await page.getByLabel('Jazyk (kód na translate.wordpress.org)').fill('sk')
  await page.getByRole('button', { name: 'Uložit nastavení' }).click()
  if (!mac) await expect.poll(langs).toEqual(['sk'])
  await app.close()
})
