// WordPress.org overview: filters, going to AI translation, consistency and the history of submissions.
import { expect, test, type Locator } from '@playwright/test'
import { launch, mock } from './helpers'

const SET = '/projects/wp-plugins/maly/stable/cs/default/'
const stat = (slug: string, name: string, pct: number, left: number) => {
  const td = (t: string, v: number) => `<td class="percent90" data-column-title="${t}" data-sort-value="${v}"><a href="#">${v}</a></td>`
  return `<tr><th title="1,000,000+ Active Installations" data-column-title="Plugin" data-sort-value="1000000"><a href="/projects/wp-plugins/${slug}/">${name}</a></th>${td('Translated Percent', pct)}${td('Translated', 10)}${td('Untranslated', left)}${td('Fuzzy', 0)}${td('Waiting', 0)}</tr>`
}
const found = (cs: string, project: string) =>
  `<tr class="project-plugins"><td><div class="string">Settings</div><div class="meta">Project: <a href="${SET}">${project}</a></div></td><td><div class="string">${cs}</div><div class="meta"><a href="${SET}?filters%5Bstatus%5D=either&#038;x=1">Source</a> | Added: 2026</div></td></tr>`

test('WordPress.org overview: filters, translation with AI, consistency, submission history', async () => {
  const wp = await mock((path) => {
    if (path === '/locale/cs/default/stats/plugins/')
      return [200, `<table id="stats-table" class="table"><tbody>${stat('hotovy', 'Hotový', 100.02, 0)}${stat('maly', 'Malý', 90.5, 2)}${stat('velky', 'Velký', 10, 900)}</tbody></table>`]
    if (path.startsWith('/locale/cs/default/wp-plugins/?')) return [200, '<div id="projects" class="projects"><div class="no-projects-found">No projects found.</div></div>']
    if (path === '/locale/cs/default/wp-plugins/maly/')
      return [200, `<table class="gp-table locale-sub-projects"><tbody><tr><td class="set-name"><strong><a href="${SET}">Stable (latest release)</a></strong></td><td class="stats fuzzy"><a>0</a></td><td class="stats untranslated"><a>1</a></td><td class="stats waiting"><a>0</a></td></tr></tbody></table>`]
    if (path.startsWith(SET + 'export-translations/'))
      return [200, 'msgid ""\nmsgstr ""\n"Content-Type: text/plain; charset=UTF-8\\n"\n\nmsgid "Save"\nmsgstr "Uložit"\n\nmsgid "Cancel"\nmsgstr ""\n']
    if (path === SET + 'import-translations/') return [200, '<form method="post" enctype="multipart/form-data" action="?done"><input type="file" name="import-file"><input type="hidden" name="status" value="waiting" /></form>']
    if (path.startsWith(SET + 'import-translations/?done')) return [200, '<div class="notice">1 translation added.</div>']
    if (path.startsWith('/consistency/?search=Settings&'))
      return [200, `<form class="consistency-form"></form><table class="gp-table consistency-table"><tbody>${found('Volby', 'Plugins - Demo')}${found('Nastavení', 'WordPress - Development')}${found('Nastavení', 'Plugins - Demo')}</tbody></table>`]
    if (path.startsWith('/consistency/?')) return [200, '<form class="consistency-form"></form>']
    return undefined
  })
  const { app, page } = await launch({ env: { GLOSA_WPORG_URL: wp.url } })
  try {
    await app.evaluate(({ session }, url) => session.fromPartition('persist:wporg').cookies.set({ url, name: 'wordpress_logged_in_test', value: 'tester|1|t|s' }), wp.url)
    await page.getByRole('button', { name: 'Přehled WordPress.org' }).click()
    await expect(page.getByText('Žádný projekt nemá čekající návrhy.')).toBeVisible()

    await page.getByRole('tab', { name: 'Nedokončené' }).click()
    await page.getByLabel('Řazení').selectOption('percent')
    await expect.poll(() => wp.requests.some((r) => r.path.includes('filter=percent-completed'))).toBe(true)

    await page.getByRole('tab', { name: 'Nejpoužívanější' }).click()
    await expect(page.getByRole('button', { name: 'Velký' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Hotový' })).toHaveCount(0)
    await page.getByLabel('Nejvýš nepřeložených').selectOption('50')
    await expect(page.getByRole('button', { name: 'Velký' })).toHaveCount(0)

    // Consistency: the most frequent variant first, the core is marked.
    await page.getByRole('tab', { name: 'Konzistence' }).click()
    await page.getByLabel('Anglický originál').fill('Settings')
    await page.getByRole('button', { name: 'Hledat' }).click()
    const variants = page.getByRole('table', { name: 'Varianty překladu: Settings' }).getByRole('row')
    await expect(variants.nth(1)).toContainText(/Nastavení.*Jádro.*2/)
    await expect(variants.nth(2)).toContainText('Volby')
    await page.getByLabel('Anglický originál').fill('Nothing')
    await page.getByRole('button', { name: 'Hledat' }).click()
    await expect(page.getByText('zatím přeložený není')).toBeVisible()

    // From a project straight to translation with AI.
    await page.getByRole('tab', { name: 'Nejpoužívanější' }).click()
    await page.getByRole('button', { name: 'Malý' }).click()
    await page.getByRole('button', { name: 'Přeložit s AI' }).click()
    const batch = page.getByRole('dialog', { name: /Přeložit 1 řetězec/ })
    await expect(batch).toBeVisible()
    // The window starts listening to keys only a moment after rendering.
    const escape = (dlg: Locator) =>
      expect(async () => {
        await page.keyboard.press('Escape')
        await expect(dlg).toBeHidden({ timeout: 500 })
      }).toPass()
    await escape(batch)

    // A submission is recorded in the history, and only the string that changed against the web.
    await page.getByRole('listbox', { name: 'Řetězce' }).getByText('Cancel', { exact: true }).click()
    await page.getByRole('textbox', { name: 'Překlad', exact: true }).fill('Zrušit')
    await page.getByRole('button', { name: 'Odeslat na WordPress.org' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Odeslat 2 řetězce' }).click()
    await expect(page.getByRole('dialog')).toContainText('1 translation added.')
    await escape(page.getByRole('dialog'))
    await page.getByRole('button', { name: 'Přehled WordPress.org' }).click()
    await page.getByRole('tab', { name: 'Historie' }).click()
    const entry = page.getByRole('article')
    await expect(entry).toContainText('čeká na schválení 1')
    await entry.getByRole('button', { name: 'Zobrazit řetězce' }).click()
    await expect(entry.getByRole('row')).toHaveCount(1)
    await expect(entry.getByRole('row')).toContainText('Zrušit')
  } finally {
    await app.close()
    await wp.close()
  }
})
