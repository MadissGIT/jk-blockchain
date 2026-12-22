// Builds report.pdf from report.html with GOST-style page numbering: the title page counts as
// page 1 but carries no number. Chrome prints numbers on every page, so the number on the title
// page is covered with a white rectangle. Page numbers for the table of contents are measured by
// hiding the sections before each one: its own pages do not change, because every section starts
// on a new page. Requires Chrome (or another browser via BROWSER_CHANNEL).
const { chromium } = require("playwright-core");
const { PDFDocument, rgb } = require("pdf-lib");
const fs = require("node:fs");
const path = require("node:path");
const html = "file://" + path.resolve(__dirname, "report.html");
const footer =
  '<div style="width:100%;text-align:center;font-size:12px;font-family:"Times New Roman",serif"><span class="pageNumber"></span></div>';
async function run() {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome" });
  const page = await browser.newPage();
  await page.goto(html);
  // Aspect ratios are fixed from the loaded images, so the layout does not depend on when they load.
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((img) => img.decode()));
    for (const img of document.images) img.style.aspectRatio = `${img.naturalWidth} / ${img.naturalHeight}`;
  });
  const pdf = () => page.pdf({ format: "A4", printBackground: true, displayHeaderFooter: true, headerTemplate: "<div></div>", footerTemplate: footer, preferCSSPageSize: true });
  const pagesOf = async (buffer) => (await PDFDocument.load(buffer)).getPageCount();
  const sections = await page.evaluate(() => [...document.querySelectorAll("#body > section")].map((s) => s.querySelector("h2").textContent.trim()));
  const showAll = () => page.evaluate(() => document.querySelectorAll("#body > section").forEach((s) => (s.style.display = "")));
  const fill = (entries) =>
    page.evaluate((entries) => {
      document.querySelector("#toc ul").innerHTML = entries
        .map((e) => `<li><span>${e.title}</span><span class="dots">&nbsp;</span><span class="pg">${e.number}</span></li>`)
        .join("");
    }, entries);
  const measure = async () => {
    await showAll();
    const total = await pagesOf(await pdf());
    const entries = [];
    for (const [k, title] of sections.slice(1).entries()) {
      await page.evaluate((k) => document.querySelectorAll("#body > section").forEach((s, i) => (s.style.display = i >= k + 1 ? "" : "none")), k);
      // +1 for the hidden contents page.
      entries.push({ title, number: String(total - (await pagesOf(await pdf())) + 2) });
    }
    await showAll();
    return entries;
  };
  // The second pass measures the layout with the filled contents, which is the one that is printed.
  fill(await measure());
  const entries = await measure();
  fill(entries);
  const doc = await PDFDocument.load(await pdf());
  const title = doc.getPage(0);
  title.drawRectangle({ x: 0, y: 0, width: title.getWidth(), height: 40, color: rgb(1, 1, 1) });
  fs.writeFileSync(path.join(__dirname, "report.pdf"), await doc.save());
  console.log("report.pdf:", doc.getPageCount(), "pages; contents:", entries.map((e) => e.title + " — " + e.number).join(", "));
  await browser.close();
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => process.exit(process.exitCode || 0));
