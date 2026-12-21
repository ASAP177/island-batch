"""End-to-end test using private local backups, never included in the release."""
import os, pathlib, sys
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
save=pathlib.Path(sys.argv[1]).resolve()
miis=pathlib.Path(sys.argv[2]).resolve()
output=pathlib.Path(sys.argv[3]).resolve()
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,**({'executable_path': os.environ['CHROMIUM_PATH']} if os.environ.get('CHROMIUM_PATH') else {}))
    page=browser.new_page(accept_downloads=True,viewport={'width':1280,'height':900})
    errors=[];remote=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:remote.append(r.url) if r.url.startswith(('http://','https://')) else None)
    page.goto((root/'index.html').as_uri(),wait_until='load')
    page.locator('#saveZip').set_input_files(str(save))
    page.wait_for_function("document.querySelector('#saveStatus').classList.contains('good')",timeout=30000)
    page.locator('#miiFiles').set_input_files(str(miis))
    page.wait_for_function("document.querySelector('#queueStatus').textContent.includes('68 Miis ready')",timeout=30000)
    assert page.locator('#current').inner_text()=='1'
    assert page.locator('#after').inner_text()=='69'
    page.locator('#backup').check()
    page.locator('#run').click()
    page.wait_for_function("document.querySelector('#progressTitle').textContent==='Import complete' || document.querySelector('#progressTitle').textContent==='Import stopped'",timeout=30000)
    assert page.locator('#progressTitle').inner_text()=='Import complete',page.locator('#log').inner_text()
    with page.expect_download() as event:
        page.locator('#download').click()
    event.value.save_as(str(output))
    page.screenshot(path=str(root/'build'/'preview.png'),full_page=True)
    assert not errors,errors
    assert not remote,remote
    print('PASS: local HTML loaded, 68 imports, 69 residents, ZIP download, zero network requests, zero browser errors.')
    browser.close()
