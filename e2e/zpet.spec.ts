// Zpět/znovu přes celý soubor (E10): Ctrl+Z vrací změny i v jiných řetězcích, psaní je jeden krok.
import { expect, test } from '@playwright/test'
import { fixture, launch } from './helpers'

test('Ctrl+Z / Ctrl+Y vrací a opakuje změny v celém souboru', async () => {
  const { app, page } = await launch({ file: fixture('ukazka-cs_CZ.po') })
  const list = page.getByRole('listbox', { name: 'Řetězce' })
  const tr = page.getByRole('textbox', { name: 'Překlad', exact: true })
  const title = page.locator('.file-title')

  await list.getByText('Welcome to %s').click()
  await tr.click()
  await page.keyboard.type('Vítejte v %s')
  await list.getByText('dashboard').click()
  await tr.fill('Otevřít nástěnku')
  await expect(title).toContainText('●')

  // Zpět skočí na změněný řetězec a vrátí ho.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(tr).toHaveValue('')
  await expect(page.locator('.center-col')).toContainText('Open the')
  // Celé napsané slovo je jeden krok.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(tr).toHaveValue('')
  await expect(page.locator('.center-col')).toContainText('Welcome to')
  // Zpět do uloženého stavu = bez neuložených změn.
  await expect(title).not.toContainText('●')

  await page.keyboard.press('ControlOrMeta+y')
  await expect(tr).toHaveValue('Vítejte v %s')
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(tr).toHaveValue('Otevřít nástěnku')
  await expect(title).toContainText('●')
  await app.close()
})
