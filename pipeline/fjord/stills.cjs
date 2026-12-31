// Step 6. Saves a still picture of every view for the first moment, for people who ask for less motion, and for browsers without WebGL 2.
// Start a web server in the top folder first (python -m http.server 8000), then: node pipeline/fjord/stills.cjs [names]
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), out = path.join(__dirname, "../../assets/fjord");
(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }), page = await browser.newPage();
  page.on("pageerror", e => { console.error(e.message); process.exitCode = 1; });
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? 8000}/pipeline/fjord/stills.html`); await page.waitForFunction(() => window.still, null, { timeout: 60000 });
  const names = process.argv.length > 2 ? process.argv.slice(2) : await page.evaluate(() => names);
  for (const n of names) { const url = await page.evaluate(k => still(k), n), data = Buffer.from(url.split(",")[1], "base64"); fs.writeFileSync(path.join(out, `${n}.jpg`), data); console.log(`${n}.jpg`, Math.round(data.length / 1024), "KB"); }
  await browser.close();
})();
