// Kontrola pravopisu (E9): jazyk kontroly podle nastavení a nabídka s opravami po pravém kliknutí.
import { expect, test } from '@playwright/test'
import { launch, openSettings } from './helpers'

test('kontrola pravopisu: jazyk z nastavení a nabídka s opravami', async () => {
  const { app, page } = await launch()
  const langs = () => app.evaluate(({ session }) => session.defaultSession.getSpellCheckerLanguages())
  // Na Macu jazyk pozná systém sám a nastavit nejde.
  const mac = process.platform === 'darwin'
  if (!mac) await expect.poll(langs).toEqual(['cs'])

  // Nativní nabídku test nevidí: zachytíme, co z ní aplikace sestaví.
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

  // Změna jazyka v nastavení přepne i kontrolu pravopisu.
  await openSettings(page)
  await page.getByLabel('Jazyk (kód na translate.wordpress.org)').fill('sk')
  await page.getByRole('button', { name: 'Uložit nastavení' }).click()
  if (!mac) await expect.poll(langs).toEqual(['sk'])
  await app.close()
})
