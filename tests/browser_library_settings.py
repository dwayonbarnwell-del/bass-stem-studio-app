"""Exercise the public controls that replaced the original More tools menu."""
import os
import shutil
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check_library(page):
    page.locator('#importProjectBtn').click()
    library = page.locator('#bassLibraryDialog')
    expect(library).to_be_visible()
    for control in ['libraryMethod', 'librarySearch', 'libraryAdd', 'libraryOpenFile', 'libraryRefresh']:
        expect(library.locator('#' + control)).to_be_visible()
    expect(library.locator('#libraryMethod option')).to_have_count(4)
    library.locator('#libraryRefresh').click()
    library.locator('#librarySearch').fill('missing song')
    expect(library.locator('#libraryCount')).to_have_text('0 songs')
    library.locator('#libraryClose').click()
    expect(library).to_be_hidden()
    page.locator('#importProjectBtn').click()
    expect(library).to_be_visible()
    expect(library.locator('#libraryAdd')).to_be_enabled()
    library.locator('#libraryClose').click()


def check_settings(page):
    page.locator('#openSettings').click()
    dialog = page.locator('#settingsDialog')
    expect(dialog).to_be_visible()
    for control in ['noteNumberSelect', 'fontSizePreset', 'bassStringSelect', 'timelineSplitSelect', 'tempo']:
        element = dialog.locator('#' + control)
        expect(element).to_be_visible()
        box = element.bounding_box()
        assert box['width'] >= 44 and box['height'] >= 44, control
    assert dialog.evaluate('d => d.scrollWidth <= d.clientWidth + 1')
    picker = dialog.get_by_label('Mute track format')
    picker.select_option('audio/mpeg')
    dialog.locator('#settingsClose').click()
    expect(page.locator('#openSettings')).to_be_focused()
    page.reload()
    page.locator('#openSettings').click()
    expect(picker).to_have_value('audio/mpeg')
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    page.locator('#openRhythm').click()
    expect(page.locator('#rhythmDialog')).to_be_visible()
    page.locator('#rhythmClose').click()
    expect(page.locator('#rhythmDialog')).to_be_hidden()


if __name__ == '__main__':
    os.chdir(Path(__file__).resolve().parents[1])
    check = {'library': check_library, 'settings': check_settings}[sys.argv[1]]
    with ThreadingHTTPServer(('127.0.0.1', 0), QuietHandler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv('BASS_TEST_BROWSER') or shutil.which('chromium'))
        for width in [320, 390, 1280]:
            page = browser.new_page(viewport={'width': width, 'height': 800}, service_workers='block')
            page.set_default_timeout(5000)
            page.goto(f'http://127.0.0.1:{server.server_port}/')
            check(page)
            page.close()
        browser.close()
    print(f'PASS {sys.argv[1]} controls on mobile and desktop')
