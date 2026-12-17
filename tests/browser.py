"""Optional browser regression tests. Run with playwright and a Chromium install."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import threading
import unittest

from playwright.sync_api import sync_playwright, expect


class Server(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Viewer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        docs = Path(__file__).resolve().parents[1] / "docs"
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), partial(Server, directory=str(docs)))
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.httpd.server_port}/"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def setUp(self):
        self.page = self.browser.new_page(viewport={"width": 1366, "height": 900})
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("response", lambda r: self.errors.append(r.url) if r.status >= 400 else None)
        self.page.set_default_timeout(5000)
        self.page.goto(self.base)
        self.find = self.page.locator
        expect(self.find(".turn").first).to_be_visible()

    def tearDown(self):
        self.page.close()
        self.assertEqual(self.errors, [])

    def choose(self, field, name):
        self.find(f'[data-pick="{field}"]').click()
        self.find('dialog input').fill(name)
        self.find('dialog input').press("Enter")

    def test_speakers_and_book(self):
        self.choose("person", "Rose Hathaway")
        expect(self.find("#matches")).to_have_text("688 results")
        expect(self.find("#scope")).to_contain_text("3,803 turns")
        self.find('[data-do="pageNext"]').click()
        expect(self.find('#pager')).to_contain_text('31–60')
        self.choose("book", "Frostbite")
        expect(self.find(".source")).to_contain_text("Frostbite")
        expect(self.find("#scope")).to_contain_text("744 turns")
        self.find('[data-do="more"]').click()
        self.choose("other", "Dimitri Belikov")
        for name in ["Dimitri Belikov", "Rose Hathaway"]:
            expect(self.find(".turn a").filter(has_text=name).first).to_be_visible()
        self.find("#min").fill("10000")
        expect(self.find("#matches")).to_have_text("0 results")
        self.find("#results [data-do=reset]").click()
        expect(self.find("#matches")).to_have_text("29,812 results")

    def test_reader_and_url(self):
        self.find(".result").nth(2).click()
        expect(self.find("#transcript")).to_be_visible()
        title = self.find("#reader h2").inner_text()
        self.page.reload()
        expect(self.find("#reader h2")).to_have_text(title)
        self.find("summary").click()
        expect(self.find(".context p")).to_be_visible()
        self.find('[data-do="display"]').click()
        self.find("#thoughts").uncheck()
        self.find("#env").uncheck()
        expect(self.find(".thought, .stage")).to_have_count(0)
        self.find('[data-do="focus"]').click()
        expect(self.find("body.focus-mode")).to_have_count(1)
        self.page.keyboard.press("Escape")
        expect(self.find("body.focus-mode")).to_have_count(0)
        self.page.keyboard.press("ArrowRight")
        self.page.keyboard.press("ArrowLeft")
        expect(self.find("#reader h2")).to_have_text(title)

    def test_directory_and_stats(self):
        self.find('nav a[href="#books"]').click()
        self.find(".directory #query").fill("Pride and Prejudice")
        self.find("#entries a").filter(has_text="Pride and Prejudice").first.click()
        expect(self.find(".source")).to_contain_text("Pride and Prejudice")
        self.find('nav a[href="#characters"]').click()
        self.find('#dirsort').select_option('turns')
        expect(self.find('#entries a').first).to_contain_text('Harry Dresden')
        self.find('nav a[href="#stats"]').click()
        expect(self.find('.person a').first).to_contain_text("Rose Hathaway")
        self.find('[data-stat="turns"]').click()
        expect(self.find('.person a').first).to_contain_text("Harry Dresden")
        with self.page.expect_download() as info:
            self.find('[data-csv="person"]').click()
        with open(info.value.path(), encoding="utf-8-sig") as file:
            self.assertEqual(len(file.readlines()), 16103)
        self.find('.person a').first.click()
        expect(self.find("#matches")).to_have_text("653 results")

    def test_splits(self):
        self.find('nav a[href="#splits"]').click()
        expect(self.find(".training")).to_contain_text("305,134")
        expect(self.find(".testing")).to_contain_text("200 test conversations")
        expect(self.find("#metrics")).to_contain_text("22,433")
        expect(self.find("#metrics")).to_contain_text("2,578")
        self.find('[data-group="id"]').click()
        expect(self.find("#metrics")).to_contain_text("1,273")
        self.find('[data-group="ood"]').click()
        expect(self.find("#metrics")).to_contain_text("1,305")
        self.find('#metrics a[href*="split=ood"]').click()
        expect(self.find("#matches")).to_have_text("100 results")
        self.page.reload()
        expect(self.find("#split-filter")).to_have_value("ood")
        self.choose("book", "Storm Front")
        expect(self.find("#matches")).to_have_text("5 results")
        self.find("#split-filter").select_option("train")
        expect(self.find("#matches")).to_have_text("0 results")
        self.find("#split-filter").select_option("test")
        expect(self.find("#matches")).to_have_text("5 results")
        self.find(".split-tag").click()
        expect(self.find("#book-cut")).to_contain_text("Storm Front")
        expect(self.find("#book-result")).to_contain_text("Plots 616–684")
        expect(self.find("#book-result")).to_contain_text("0 eligible scenes")
        self.find("#book-cut").click()
        self.find("dialog input").fill("les miserables")
        self.find("dialog input").press("Enter")
        self.page.reload()
        expect(self.find("#book-cut")).to_contain_text("Les Misérables")
        expect(self.find("#book-result .exception")).to_contain_text("3,561 training prompts")
        self.find('#book-result a[href*="split=test"]').click()
        expect(self.find("#matches")).to_have_text("5 results")
        expect(self.find(".source")).to_contain_text("Les Misérables")

    def test_split_layout(self):
        self.page.goto(self.base + "#splits")
        expect(self.find("#metrics table")).to_be_visible()
        for width in [1024, 801, 600, 375, 320]:
            self.page.set_viewport_size({"width": width, "height": 780})
            self.assertTrue(self.page.evaluate("document.body.scrollWidth <= innerWidth"))
        self.find('.audit a').click()
        expect(self.find("#matches")).to_have_text("5 results")
        self.assertTrue(self.page.evaluate("document.body.scrollWidth <= innerWidth"))


    def test_mobile(self):
        self.page.set_viewport_size({"width": 375, "height": 770})
        self.find(".result").first.click()
        expect(self.find("#reader")).to_be_visible()
        self.assertTrue(self.page.evaluate("document.body.scrollWidth <= innerWidth"))
        self.find(".back").click()
        expect(self.find("#reader")).to_be_hidden()
        self.find('nav a[href="#stats"]').click()
        expect(self.find('.charts')).to_be_visible()
        self.assertTrue(self.page.evaluate("document.body.scrollWidth <= innerWidth"))


if __name__ == "__main__":
    unittest.main()

