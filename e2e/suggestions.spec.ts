// WordPress.org overview and handling of waiting suggestions. The HTML matches the pages of translate.wordpress.org.
import { expect, test } from '@playwright/test'
import { launch, mock } from './helpers'

const SET = '/projects/wp-plugins/demo/stable/cs/default/'
const card = (slug: string, name: string, waiting: string) => `<div class="project project-wp-plugins project-wp-plugins-${slug} percent-90">
  <div class="project-name"><h4><a href="/locale/cs/default/wp-plugins/${slug}/">${name}</a></h4></div>
  <div class="project-status-waiting"><span class="project-status-title">Waiting/Fuzzy</span><span class="project-status-value">${waiting}</span></div>
  <div class="project-status-remaining"><span class="project-status-title">Remaining</span><span class="project-status-value">1,204</span></div>
  <div class="project-status-progress"><span class="project-status-title">Progress</span><span class="project-status-value">92%</span></div></div>`
const stat = (c: string, n: number) => `<td class="stats ${c}">\n<a href="${SET}?filters%5Bstatus%5D=${c}">${n}</a>\t</td>`

const TEXTS: Record<string, [string, string]> = {
  '11': ['Save &lt;b&gt;%s&lt;/b&gt;', 'Uložit &lt;b&gt;%s&lt;/b&gt;'],
  '12': ['Delete %d items', 'Smazat položky'],
  '13': ['Cancel', 'Zrušit']
}
const row = (id: string, status: string, editor: boolean) => {
  const [src, cs] = TEXTS[id]
  const btn = (c: string, s: string) => `<button class="button  ${c}" tabindex="-1" data-nonce="n-${s}-${id}"><strong>+</strong></button>`
  return `<tr class="preview status-${status} priority-normal no-warnings has-translations" id="preview-9${id}-${id}" row="9${id}-${id}"><td></td></tr>
<tr class="editor status-${status} priority-normal no-warnings has-translations" id="editor-9${id}-${id}" row="9${id}-${id}"><td colspan="5">
<span class="original">x</span><span aria-hidden="true" class="original-raw">${src}</span>
<textarea placeholder="Enter translation here" class="foreign-text" name="translation[9${id}][]" id="translation_9${id}_0">${cs}</textarea>
<dl><dt>Translated by:</dt>\n<dd><a href="#">Jana (jana)</a></dd></dl>
${editor ? btn('is-primary approve', 'current') + btn('reject', 'rejected') : ''}</td></tr>`
}

test('WordPress.org overview: project, suggestions, approve and reject', async () => {
  let editor = true
  let expired = false
  const waiting = new Set(['11', '12', '13'])
  const wp = await mock((path, body) => {
    if (path.startsWith('/locale/cs/default/wp-plugins/?')) {
      const page2 = path.includes('page=2')
      return [200, `<div id="projects" class="projects">${page2 ? card('dalsi', 'Další plugin&hellip;', '7') : card('demo', 'Demo &#8211; plugin', '3')}</div><span class="current">${page2 ? 2 : 1}</span>${page2 ? '' : '<a href="?filter=x&#038;page=2">2</a>'}`]
    }
    if (path === '/locale/cs/default/wp-plugins/demo/')
      return [200, `<table class="gp-table locale-sub-projects"><tbody><tr>\n<td class="set-name"><strong><a href="${SET}">Stable (latest release)</a></strong></td>${stat('fuzzy', 0)}${stat('untranslated', 5)}${stat('waiting', waiting.size)}</tr></tbody></table>`]
    if (path === SET + '-set-status/') {
      const p = new URLSearchParams(body)
      const id = p.get('translation_id')!
      const status = p.get('status')!
      if (expired || p.get('_gp_route_nonce') !== `n-${status}-${id}`) return [403, 'An error has occurred. Please try again.']
      waiting.delete(id)
      return [200, row(id, status, true)]
    }
    if (path.startsWith(SET + '?')) return [200, `<script>var $gp_editor_options = {"can_approve":"${editor ? 1 : ''}"};</script><table>${[...waiting].map((i) => row(i, 'waiting', editor)).join('')}</table>`]
    return undefined
  })
  const { app, page } = await launch({ env: { GLOSA_WPORG_URL: wp.url } })
  const posts = () => wp.requests.filter((r) => r.method === 'POST').map((r) => Object.fromEntries(new URLSearchParams(r.body)))
  try {
    await app.evaluate(({ session }, url) => session.fromPartition('persist:wporg').cookies.set({ url, name: 'wordpress_logged_in_test', value: 'tester|1|t|s' }), wp.url)
    await page.getByRole('button', { name: 'Přehled WordPress.org' }).click()
    await expect(page.getByRole('row', { name: /Demo – plugin/ })).toContainText('92 %')
    await page.getByRole('button', { name: 'Načíst další' }).click()
    await expect(page.getByRole('button', { name: 'Další plugin…' })).toBeVisible()
    await page.getByRole('button', { name: 'Demo – plugin' }).click()
    await page.getByRole('button', { name: 'Projít návrhy' }).click()

    const item = (name: string) => page.getByRole('article', { name, exact: true })
    await expect(item('Save <b>%s</b>')).toContainText('Uložit <b>%s</b>')
    await expect(item('Save <b>%s</b>')).toContainText('Jana (jana)')
    await expect(item('Delete %d items')).toContainText('Zástupné symboly')

    await item('Save <b>%s</b>').getByRole('button', { name: 'Schválit' }).click()
    await expect(item('Save <b>%s</b>')).toContainText('Schváleno')
    await item('Delete %d items').getByRole('button', { name: 'Odmítnout' }).click()
    await expect(item('Delete %d items')).toContainText('Odmítnuto')
    expect(posts()).toEqual([
      { translation_id: '11', status: 'current', _gp_route_nonce: 'n-current-11' },
      { translation_id: '12', status: 'rejected', _gp_route_nonce: 'n-rejected-12' }
    ])

    // WordPress.org refuses: the suggestion stays unhandled and the error is visible.
    expired = true
    await item('Cancel').getByRole('button', { name: 'Schválit' }).click()
    await expect(item('Cancel')).toContainText('odmítl (403)')
    await expect(item('Cancel').getByRole('button', { name: 'Schválit' })).toBeEnabled()

    // Without permission to approve: suggestions are only for viewing.
    editor = false
    await page.getByRole('button', { name: 'Načíst znovu' }).click()
    await expect(page.getByText('nemáte právo schvalovat')).toBeVisible()
    await expect(page.getByRole('article')).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Schválit' })).toHaveCount(0)

    // History: both decisions in one record including texts; the one refused by the server is not there.
    await page.getByRole('button', { name: 'Zpět na projekt' }).click()
    const entry = page.getByRole('article')
    await expect(entry).toHaveCount(1)
    await expect(entry).toContainText('schváleno 1, odmítnuto 1')
    await expect(entry).toContainText('tester')
    await entry.getByRole('button', { name: 'Zobrazit řetězce' }).click()
    await expect(entry.getByRole('row', { name: /Uložit <b>%s<\/b>/ })).toContainText('Schváleno')
    await expect(entry.getByRole('row', { name: /Smazat položky/ })).toContainText('Odmítnuto')
    await expect(entry).not.toContainText('Zrušit')
    await page.getByRole('button', { name: 'Zpět na přehled' }).click()
    await expect(page.getByRole('row', { name: /Demo – plugin/ })).toContainText('naposledy')
    await page.getByRole('tab', { name: 'Historie' }).click()
    await page.getByLabel('Hledat v historii').fill('smazat')
    await expect(page.getByRole('article')).toHaveCount(1)
    await page.getByLabel('Hledat v historii').fill('neexistuje')
    await expect(page.getByRole('article')).toHaveCount(0)
  } finally {
    await app.close()
    await wp.close()
  }
})
