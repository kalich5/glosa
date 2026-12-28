// Undo/redo across the whole file (E10): Ctrl+Z reverts changes in other strings too, typing is one step.
import { expect, test } from '@playwright/test'
import { fixture, launch } from './helpers'

test('Ctrl+Z / Ctrl+Y undoes and redoes changes in the whole file', async () => {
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

  // Undo jumps to the changed string and reverts it.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(tr).toHaveValue('')
  await expect(page.locator('.center-col')).toContainText('Open the')
  // A whole typed word is one step.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(tr).toHaveValue('')
  await expect(page.locator('.center-col')).toContainText('Welcome to')
  // Undo to the saved state = no unsaved changes.
  await expect(title).not.toContainText('●')

  await page.keyboard.press('ControlOrMeta+y')
  await expect(tr).toHaveValue('Vítejte v %s')
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(tr).toHaveValue('Otevřít nástěnku')
  await expect(title).toContainText('●')
  await app.close()
})
