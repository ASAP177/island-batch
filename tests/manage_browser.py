from playwright.sync_api import sync_playwright
from pathlib import Path
import os,sys
root=Path(__file__).resolve().parents[1]
save,cloth,mii=sys.argv[1:]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'))
 page=b.new_page(accept_downloads=True)
 issues=[]
 page.on('pageerror',lambda e:issues.append(str(e)))
 page.on('request',lambda r:issues.append(r.url) if r.url.startswith('http') else None)
 page.goto((root/'index.html').as_uri())
 page.set_default_timeout(8000)
 print(issues)
 page.set_input_files('#saveZip',save)
 page.wait_for_selector('#repairBox:not(.hidden)')
 assert page.inner_text('#current')=='68' and '#42' in page.inner_text('#stale')
 page.check('#backup')
 page.set_input_files('#miiFiles',[cloth,mii])
 page.wait_for_selector('#queue tr')
 assert page.is_disabled('#run')
 page.check('#repair')
 page.locator('#residents .delete').nth(1).check()
 assert page.inner_text('#after')=='68'
 page.once('dialog',lambda d:d.dismiss())
 page.click('#run')
 assert page.is_hidden('#download')
 page.once('dialog',lambda d:d.accept())
 page.click('#run')
 page.wait_for_function("!document.querySelector('#backup').disabled")
 print(page.inner_text('#log'))
 assert page.is_visible('#download')
 with page.expect_download() as d:page.click('#download')
 assert d.value.suggested_filename.endswith('.zip')
 page.click('#clearQueue')
 assert page.is_hidden('#download')
 assert not issues,issues
 print('Browser test passed')
 b.close()
