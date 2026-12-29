"""Optional checks on local portals using only the runner's synthetic sessions."""
import os
from pathlib import Path
from urllib.parse import urlparse


def scan(page, name):
    if os.getenv('MENTORA_AXE') != '1':
        return
    if urlparse(page.url).hostname != '127.0.0.1':
        raise RuntimeError('Only local portal pages can be scanned')
    axe = Path(__file__).resolve().parents[1] / 'student/node_modules/axe-core/axe.min.js'
    if not page.evaluate('Boolean(window.axe)'):
        page.evaluate(axe.read_text()+'\n;void 0')
    old = page.viewport_size
    failed = False
    try:
        for width in (390, 1366):
            page.set_viewport_size({'width':width, 'height':850})
            result = page.evaluate("""async () => {
              await document.fonts.ready;
              const r = await axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']},
                resultTypes:['violations'],iframes:false});
              return {overflow:document.documentElement.scrollWidth>innerWidth,
                violations:r.violations.map(v=>[v.id,v.nodes.length,
                  [...new Set(v.nodes.map(n=>n.target.join(' ').slice(-68)))].slice(0,4)])};
            }""")
            print('Accessibility',name,width,result,flush=True)
            failed |= result['overflow'] or bool(result['violations'])
        if failed:
            raise RuntimeError('Accessibility regression in '+name)
    finally:
        page.set_viewport_size(old)


def keyboard_dialog(page, opener):
    if os.getenv('MENTORA_AXE') != '1':
        return
    opener.focus()
    page.keyboard.press('Enter')
    dialog = page.get_by_role('dialog')
    dialog.wait_for()
    for key in ['Tab','Tab','Shift+Tab','Escape']:
        if not dialog.evaluate('(d)=>d.contains(document.activeElement)'):
            raise RuntimeError('Dialog lost keyboard focus')
        page.keyboard.press(key)
    dialog.wait_for(state='hidden')
    page.wait_for_function('(el)=>document.activeElement===el',arg=opener.element_handle(),timeout=3000)
    print('Dialog keyboard navigation and focus return passed',flush=True)


def navigation(page, manager=False):
    if os.getenv('MENTORA_AXE') != '1':
        return
    target = '#manager-content' if manager else '#content'
    skip = page.locator('a[href="'+target+'"]')
    skip.focus()
    page.keyboard.press('Enter')
    page.wait_for_function('(id)=>document.activeElement===document.querySelector(id)',arg=target,timeout=4500)
    old = page.viewport_size
    try:
        page.set_viewport_size({'width':390,'height':850})
        opener=page.get_by_role('button', name='Open navigation' if manager else 'Open student navigation',exact=True)
        keyboard_dialog(page,opener)
    finally:
        page.set_viewport_size(old)
    print('Skip link and mobile drawer passed', 'manager' if manager else 'student',flush=True)
