// Drives the built Excalidraw app in headless Chrome and pastes into it through the clipboard,
// the way a person does after copying cells in a spreadsheet, then reads the drawing the app
// saved (its own browser storage) and the app's own "Export image... > SVG" output.
//
//   node paste.mjs table      cells copied from a spreadsheet (tab-separated rows) paste as a
//                             grouped grid of rectangles with the cell text inside, in the same
//                             rows and columns, kept after a reload                      (proof)
//   node paste.mjs unchanged  plain text, numeric two-column data (the chart dialog) and copied
//                             Excalidraw elements paste exactly as in stock v0.18.1       (guard)
//
// Needs the app built into $MODJOLT_BUILD/app (the build command does that) and Google Chrome
// or Chromium (set CHROME to its path if it is somewhere unusual).
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const mode = process.argv[2];
if (mode !== "table" && mode !== "unchanged") {
  console.error("usage: node paste.mjs table|unchanged");
  process.exit(2);
}
const ROOT = path.join(process.env.MODJOLT_BUILD || process.env.APEX_BUILD || "", "app");
if (!fs.existsSync(path.join(ROOT, "index.html"))) {
  console.error(`no built app at ${ROOT} (run the build first)`);
  process.exit(2);
}

const findChrome = () => {
  const candidates = [
    process.env.CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const found = candidates.find((c) => fs.existsSync(c));
  if (!found) {
    console.error("no Chrome/Chromium found; set CHROME");
    process.exit(2);
  }
  return found;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let done = false;
const fail = (msg) => {
  console.error(`FAIL: ${msg}`);
  cleanup();
  process.exit(1);
};

// ---- a tiny static server for the build ------------------------------------------------
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json", ".wasm": "application/wasm",
};
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p === "/__blank") {
    res.writeHead(200, { "content-type": "text/html" });
    return res.end("<!doctype html><title>blank</title>");
  }
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
const appUrl = `${origin}/`;

// ---- headless Chrome over the DevTools protocol ----------------------------------------
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "paste-chrome-"));
const downloads = fs.mkdtempSync(path.join(os.tmpdir(), "paste-dl-"));
const chrome = spawn(
  findChrome(),
  [
    // --no-sandbox: the check already runs inside the operating-system sandbox, and Chrome
    // cannot start its own sandbox nested inside that one
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-crash-reporter",
    "--disable-breakpad", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--hide-scrollbars", "--force-device-scale-factor=1", "--window-size=1200,800",
    `--user-data-dir=${profile}`, "--remote-debugging-port=0", "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
let chromeErr = "";
chrome.stderr.on("data", (d) => (chromeErr += d));
function cleanup() {
  done = true;
  try { chrome.kill("SIGKILL"); } catch {}
  try { server.close(); } catch {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  try { fs.rmSync(downloads, { recursive: true, force: true }); } catch {}
}
process.on("exit", cleanup);
process.on("unhandledRejection", (e) => fail(String(e?.stack || e)));
process.on("uncaughtException", (e) => fail(String(e?.stack || e)));
setTimeout(() => fail("timed out"), 280_000);
chrome.on("exit", (code, sig) => {
  if (!done) fail(`Chrome stopped (${code ?? sig}): ${chromeErr.slice(-800)}`);
});

let port;
for (let i = 0; i < 300 && !port; i++) {
  const f = path.join(profile, "DevToolsActivePort");
  if (fs.existsSync(f)) port = fs.readFileSync(f, "utf8").split("\n")[0].trim() || undefined;
  if (!port) await sleep(100);
}
if (!port) fail(`Chrome did not start: ${chromeErr.slice(-500)}`);
const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = targets.find((t) => t.type === "page");

const connect = async (url) => {
  const ws = new WebSocket(url);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let nextId = 1;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    }
  };
  return (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`no answer from Chrome to ${method}`));
      }, 20_000);
      pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
};
const browser = await connect(version.webSocketDebuggerUrl);
const send = await connect(page.webSocketDebuggerUrl);

const evaluate = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const waitFor = async (expr, what, ms = 60_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if (await evaluate(expr)) return; } catch {}
    await sleep(250);
  }
  fail(`waited ${ms / 1000}s for ${what}`);
};
const move = async (x, y) => {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await sleep(100);
};
const click = async (x, y) => {
  await move(x, y);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  await sleep(300);
};
const clickEl = async (elExpr) => {
  const box = await evaluate(`(() => { const el = (${elExpr}); if (!el) return null;
    el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  if (!box) return false;
  await click(box.x, box.y);
  return true;
};
const key = async (k, code, keyCode, extra = {}) => {
  await send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: keyCode, ...extra });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: keyCode, modifiers: extra.modifiers || 0 });
  await sleep(200);
};

await send("Page.enable");
await send("Runtime.enable");
// the app's offline service worker would answer the blank page with the app itself
await send("Network.enable");
await send("Network.setBypassServiceWorker", { bypass: true });
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
await send("Emulation.setFocusEmulationEnabled", { enabled: true });
await browser("Browser.grantPermissions", { origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
await browser("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
await send("Page.addScriptToEvaluateOnNewDocument", {
  source: `for (const k of ["showSaveFilePicker", "showOpenFilePicker", "showDirectoryPicker"]) { try { delete window[k]; delete Window.prototype[k]; } catch {} }`,
});

const appState = {
  scrollX: 0, scrollY: 0, zoom: { value: 1 }, theme: "light", viewBackgroundColor: "#ffffff",
  exportBackground: true, exportWithDarkMode: false, exportEmbedScene: false, exportScale: 1,
  gridModeEnabled: false, name: "paste",
};
const load = async (fresh) => {
  if (fresh) {
    await send("Page.navigate", { url: appUrl + "__blank" });
    await waitFor(`document.title === "blank" && document.readyState === "complete"`, "a blank page", 15_000);
    await sleep(300);
    await evaluate(`localStorage.clear(); localStorage.setItem("excalidraw", "[]");
      localStorage.setItem("excalidraw-state", ${JSON.stringify(JSON.stringify(appState))}); true`);
  }
  await send("Page.navigate", { url: appUrl });
  await waitFor(`!!document.querySelector("canvas.excalidraw__canvas.interactive") && !document.querySelector(".LoadingMessage")`, "the canvas");
  await sleep(1500);
};

// The drawing as the app saved it to this browser's storage (it saves shortly after a change).
const saved = () => evaluate(`JSON.parse(localStorage.getItem("excalidraw") || "[]").filter((e) => !e.isDeleted)`);
const waitSavedCount = async (n, what) => {
  await waitFor(`JSON.parse(localStorage.getItem("excalidraw") || "[]").filter((e) => !e.isDeleted).length >= ${n}`, what, 15_000);
  await sleep(800); // let the last debounced save land
  return saved();
};

// Put `items` (mime type -> text) on the system clipboard, point at (x, y) on the canvas and
// press the paste shortcut, as a person would. The app gets a trusted "paste" event.
const paste = async (items, x = 300, y = 200) => {
  await key("Escape", "Escape", 27);
  await click(1100, 760); // an empty spot of the canvas, to give it focus
  const ok = await evaluate(`(async () => {
    const items = ${JSON.stringify(items)};
    await navigator.clipboard.write([new ClipboardItem(Object.fromEntries(
      Object.entries(items).map(([t, v]) => [t, new Blob([v], { type: t })]))) ]);
    return (await navigator.clipboard.readText()) === items["text/plain"];
  })()`);
  if (!ok) fail("could not put the test data on the clipboard");
  await move(x, y);
  // the editing command "paste" is what Cmd/Ctrl+V runs: a trusted paste event with the clipboard
  await key("v", "KeyV", 86, { modifiers: process.platform === "darwin" ? 4 : 2, commands: ["paste"] });
  await sleep(1000);
};

// Export image... > SVG through the app's own menu; returns the downloaded file
const exportSvg = async () => {
  await key("Escape", "Escape", 27);
  await click(1100, 760);
  for (const f of fs.readdirSync(downloads)) fs.rmSync(path.join(downloads, f), { force: true });
  if (!(await clickEl(`document.querySelector('[data-testid="main-menu-trigger"]')`))) fail("no main menu button");
  await waitFor(`[...document.querySelectorAll(".dropdown-menu-item")].some((el) => el.textContent.trim().startsWith("Export image"))`, "the main menu", 10_000);
  await clickEl(`[...document.querySelectorAll(".dropdown-menu-item")].find((el) => el.textContent.trim().startsWith("Export image"))`);
  await waitFor(`!!document.querySelector('button[aria-label="Export to SVG"]')`, "the export dialog", 10_000);
  await clickEl(`document.querySelector('button[aria-label="Export to SVG"]')`);
  const end = Date.now() + 30_000;
  let svg;
  while (Date.now() < end && !svg) {
    const f = fs.readdirSync(downloads).find((x) => x.endsWith(".svg"));
    if (f) {
      const s = fs.readFileSync(path.join(downloads, f), "utf8");
      if (s.includes("</svg>")) svg = s;
    }
    if (!svg) await sleep(250);
  }
  if (!svg) fail("Export to SVG did not produce a file");
  await key("Escape", "Escape", 27);
  return svg;
};
const unescapeXml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const svgTexts = (svg) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => unescapeXml(m[1]));

const near = (a, b, tol = 0.51) => Math.abs(a - b) <= tol;

// Checks that `els` is a grid of cells for `cells` (rows of strings) and returns a summary
const checkGrid = (els, cells, label) => {
  const rows = cells.length, cols = cells[0].length;
  const rects = els.filter((e) => e.type === "rectangle");
  const texts = els.filter((e) => e.type === "text");
  const others = els.filter((e) => e.type !== "rectangle" && e.type !== "text");
  if (others.length) fail(`${label}: unexpected elements ${others.map((e) => e.type).join(", ")}`);
  const filled = cells.flat().filter((c) => c.trim() !== "").length;
  if (rects.length !== rows * cols) fail(`${label}: expected ${rows * cols} cells (rectangles), found ${rects.length} (and ${texts.length} texts)`);
  if (texts.length !== filled) fail(`${label}: expected ${filled} texts, found ${texts.length}`);
  // rows and columns: every cell of a row has the same top and height; of a column, the same left and width
  const xs = [...new Set(rects.map((r) => Math.round(r.x)))].sort((a, b) => a - b);
  const ys = [...new Set(rects.map((r) => Math.round(r.y)))].sort((a, b) => a - b);
  if (xs.length !== cols || ys.length !== rows) fail(`${label}: cells are not in ${rows} rows x ${cols} columns (found ${ys.length} distinct tops, ${xs.length} distinct lefts)`);
  const grid = ys.map((y) => xs.map((x) => rects.find((r) => Math.round(r.x) === x && Math.round(r.y) === y)));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r][c];
      if (!cell) fail(`${label}: no cell at row ${r + 1}, column ${c + 1}`);
      if (!near(cell.height, grid[r][0].height)) fail(`${label}: row ${r + 1} has cells of different heights`);
      if (!near(cell.width, grid[0][c].width)) fail(`${label}: column ${c + 1} has cells of different widths`);
      if (c > 0 && !near(grid[r][c - 1].x + grid[r][c - 1].width, cell.x, 1)) fail(`${label}: row ${r + 1}, columns ${c} and ${c + 1} do not touch`);
      if (r > 0 && !near(grid[r - 1][c].y + grid[r - 1][c].height, cell.y, 1)) fail(`${label}: column ${c + 1}, rows ${r} and ${r + 1} do not touch`);
      const bound = texts.filter((t) => t.containerId === cell.id);
      const want = cells[r][c];
      if (want.trim() === "") {
        if (bound.length) fail(`${label}: empty cell at row ${r + 1}, column ${c + 1} has text`);
        continue;
      }
      if (bound.length !== 1) fail(`${label}: cell at row ${r + 1}, column ${c + 1} has ${bound.length} texts inside, expected 1`);
      const t = bound[0];
      if (t.originalText !== want) fail(`${label}: row ${r + 1}, column ${c + 1} reads ${JSON.stringify(t.originalText)}, expected ${JSON.stringify(want)}`);
      if (t.text !== want) fail(`${label}: the text in row ${r + 1}, column ${c + 1} was wrapped (${JSON.stringify(t.text)})`);
      if (!(cell.boundElements || []).some((b) => b.id === t.id && b.type === "text")) fail(`${label}: the text of row ${r + 1}, column ${c + 1} is not bound to its cell`);
      if (t.x < cell.x - 0.5 || t.y < cell.y - 0.5 || t.x + t.width > cell.x + cell.width + 0.5 || t.y + t.height > cell.y + cell.height + 0.5) fail(`${label}: the text of row ${r + 1}, column ${c + 1} sticks out of its cell`);
    }
  }
  // one group holding exactly these elements
  const common = els[0].groupIds.filter((g) => els.every((e) => e.groupIds.includes(g)));
  if (!common.length) fail(`${label}: the cells are not grouped together`);
  return { rows, cols, group: common[0], left: xs[0], top: ys[0], widths: grid[0].map((c) => Math.round(c.width)), heights: grid.map((r) => Math.round(r[0].height)) };
};

if (mode === "table") {
  await load(true);
  // 3 columns x 4 rows with a header, text and numbers, as Google Sheets puts it on the clipboard
  const cells = [
    ["Fruit", "Quantity", "Price"],
    ["Apples", "12", "$1.20"],
    ["Bananas", "7", "$0.45"],
    ["Cherries, dark", "300", "$12.00"],
  ];
  const tsv = cells.map((r) => r.join("\t")).join("\n");
  const html = `<google-sheets-html-origin><table>${cells.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`;
  await paste({ "text/plain": tsv, "text/html": html }, 300, 200);
  const dialog = await evaluate(`!!document.querySelector(".PasteChartDialog")`);
  if (dialog) fail("pasting a table opened the chart dialog");
  let els = await waitSavedCount(1, "the pasted data in the saved drawing").catch(() => []);
  console.log("saved after paste:", JSON.stringify(els.map((e) => ({ type: e.type, x: Math.round(e.x), y: Math.round(e.y), w: Math.round(e.width), h: Math.round(e.height), text: e.originalText, groupIds: e.groupIds.length }))));
  const a = checkGrid(els, cells, "spreadsheet paste");
  console.log("grid:", JSON.stringify(a));

  // Excel style: Windows line ends, a trailing line end, an empty top-left cell and an empty cell
  const cells2 = [
    ["", "Q1", "Q2"],
    ["North", "10", ""],
    ["South", "7", "9"],
  ];
  await paste({ "text/plain": cells2.map((r) => r.join("\t")).join("\r\n") + "\r\n" }, 300, 520);
  const all = await waitSavedCount(els.length + 9, "the second pasted table in the saved drawing");
  const second = all.filter((e) => !els.some((p) => p.id === e.id));
  const b = checkGrid(second, cells2, "Excel-style paste");
  if (b.group === a.group) fail("two pasted tables share one group");
  console.log("grid 2:", JSON.stringify(b));

  // kept after a reload: the reloaded app draws every cell (its own SVG export)
  els = all;
  await load(false);
  const reloaded = await saved();
  if (reloaded.length !== els.length) fail(`after a reload the drawing has ${reloaded.length} elements, expected ${els.length}`);
  checkGrid(reloaded.filter((e) => e.groupIds.includes(a.group)), cells, "after reload");
  const svg = await exportSvg();
  const rectCount = (svg.match(/<g stroke-linecap="round" transform/g) || []).length;
  const texts = svgTexts(svg);
  console.log("export: shapes", rectCount, "texts", JSON.stringify(texts));
  for (const want of [...cells.flat(), ...cells2.flat()].filter((c) => c)) {
    if (!texts.includes(want)) fail(`the reloaded drawing's SVG export does not show ${JSON.stringify(want)}`);
  }
  if (rectCount < 21) fail(`the reloaded drawing's SVG export has ${rectCount} shapes, expected 21 cells`);
  console.log("OK: spreadsheet cells paste as a grouped grid of cells with the values in row and column order, kept after a reload");
  cleanup();
  process.exit(0);
}

// ---- unchanged: what pastes today still pastes the same way ---------------------------------
const summary = (els) => els.map((e) => ({
  type: e.type, w: Math.round(e.width), h: Math.round(e.height), text: e.originalText ?? null,
  bound: !!e.containerId, groups: e.groupIds.length,
}));
const results = {};

// 1. a line of plain text: one text element
await load(true);
await paste({ "text/plain": "Hello world" });
results.plainText = summary(await waitSavedCount(1, "the pasted text"));

// 2. several lines of plain text (no tabs): one text element per line, as today
await load(true);
await paste({ "text/plain": "first line\nsecond line\nthird line" });
results.multiLine = summary(await waitSavedCount(1, "the pasted lines"));

// 3. a single row copied from a spreadsheet (tabs, but one row): text, as today
await load(true);
await paste({ "text/plain": "alpha\tbeta\tgamma" });
results.oneRow = summary(await waitSavedCount(1, "the pasted row"));

// 4. numeric two-column data: the chart dialog, and a bar chart from it
await load(true);
await paste({ "text/plain": "Month\tSales\nJan\t10\nFeb\t25\nMar\t17" });
await waitFor(`!!document.querySelector(".PasteChartDialog .ChartPreview svg")`, "the chart dialog with previews", 15_000);
results.chartDialogButtons = await evaluate(`document.querySelectorAll(".PasteChartDialog .ChartPreview").length`);
await clickEl(`document.querySelector(".PasteChartDialog .ChartPreview")`);
results.chart = summary(await waitSavedCount(5, "the pasted chart"));

// 5. Excalidraw elements copied from Excalidraw (its clipboard format)
await load(true);
const clip = {
  type: "excalidraw/clipboard",
  elements: [
    { type: "rectangle", id: "r1", x: 0, y: 0, width: 120, height: 80, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 1, version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false },
    { type: "ellipse", id: "e1", x: 200, y: 0, width: 60, height: 60, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 2, version: 1, versionNonce: 2, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false },
  ],
  files: {},
};
await paste({ "text/plain": JSON.stringify(clip) });
results.elements = summary(await waitSavedCount(2, "the pasted elements"));

console.log("result:", JSON.stringify(results));
// Recorded from stock Excalidraw v0.18.1 (a2ec2889) with this same script.
const STOCK = process.env.PASTE_RECORD ? null : JSON.parse(fs.readFileSync(new URL("./stock-paste.json", import.meta.url), "utf8"));
if (!STOCK) {
  fs.writeFileSync(process.env.PASTE_RECORD, JSON.stringify(results, null, 1) + "\n");
  console.log("recorded to", process.env.PASTE_RECORD);
  cleanup();
  process.exit(0);
}
for (const k of Object.keys(STOCK)) {
  if (JSON.stringify(results[k]) !== JSON.stringify(STOCK[k])) {
    fail(`${k} pastes differently from stock v0.18.1:\n  now:   ${JSON.stringify(results[k])}\n  stock: ${JSON.stringify(STOCK[k])}`);
  }
}
console.log("OK: plain text, a single row, numeric chart data (dialog and chart) and Excalidraw elements paste exactly as in stock v0.18.1");
cleanup();
process.exit(0);
