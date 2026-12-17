from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch();page=b.new_page(viewport={'width':1280,'height':820});page.goto('http://localhost:5173/cadet-2d.html');page.wait_for_timeout(1700);f=page.frames[-1];f.locator('canvas').click();page.keyboard.press('F2');page.keyboard.down('Space');page.wait_for_timeout(800);page.keyboard.up('Space');page.wait_for_timeout(1400);page.screenshot(path='artifacts/classic-restored.png');print(f.locator('canvas').bounding_box());b.close()
