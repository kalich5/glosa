// Choice of appearance: it is saved, applied at once and stays after a restart.
import { expect, test } from '@playwright/test'
import { launch, openSettings } from './helpers'

test('appearance: follows Windows by default, the Dark choice survives a restart', async () => {
  let a = await launch()
  const theme = () => a.app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)
  try {
    expect(await theme()).toBe('system')
    await openSettings(a.page)
    await a.page.getByRole('radio', { name: 'Tmavý' }).click()
    await a.page.getByRole('button', { name: 'Uložit nastavení' }).click()
    await expect.poll(theme).toBe('dark')
    await a.app.close()
    a = await launch({ userData: a.userData })
    expect(await theme()).toBe('dark')
    await openSettings(a.page)
    await expect(a.page.getByRole('radio', { name: 'Tmavý' })).toBeChecked()
  } finally {
    await a.app.close()
  }
})
