# excalidraw/excalidraw: Paste spreadsheet data as a table in Excalidraw

_In the author's words:_ Paste spreadsheet data as a table (excalidraw#3762: "an option to paste tabular data as a table instead of a chart"). Copying cells from a spreadsheet (tab-separated rows) and pasting into Excalidraw creates a grouped grid of rectangles with the cell text inside, in the same rows and columns. Everything else pastes as before: plain text, numeric chart data (chart dialog), Excalidraw elements.

## What it does

**Benefit:** copy cells in a spreadsheet (Google Sheets, Excel, LibreOffice, Numbers) and paste them into Excalidraw: you get a hand-drawn **table**, a grid of rectangles with each cell's text centred inside, in the same rows and columns, grouped so it moves as one piece. In stock Excalidraw the same paste gives one line of text per row, with the cells run together.

Answers [excalidraw/excalidraw#3762 "Adding option to paste tabular data as a rough table"](https://github.com/excalidraw/excalidraw/issues/3762), and is a practical answer for the paste part of the table request [excalidraw/excalidraw#4847](https://github.com/excalidraw/excalidraw/issues/4847).

![After: two pasted tables (a Google Sheets copy and an Excel-style copy with empty cells)](images/after-two-tables.png)

![Unchanged: numeric two-column data still opens the chart dialog](images/after-chart-dialog-unchanged.png)

- **Verified on:** Excalidraw **v0.18.1** (commit `a2ec2889babf`).
- **When it applies:** tab-separated text (what spreadsheets put on the clipboard) with at least 2 rows and 2 columns and the same number of cells in every row. Columns are as wide as their widest cell, rows as tall as their tallest. Empty cells stay empty rectangles. The table uses the current stroke colour, width, style, sloppiness, opacity, font and font size.
- **Everything else is unchanged:** plain text, a single row, copied Excalidraw elements, and numeric data of one or two columns (which opens the **Paste charts** dialog, exactly as before). Shift+Ctrl/Cmd+V still pastes the cells as plain text (by the code path; not covered by a check).
- **Saved in the drawing:** the table is ordinary rectangles and bound text, so stock Excalidraw opens the file normally.

**Checks** (headless Chrome against the built app; the data goes onto the real system clipboard and is pasted with the paste command, so the app gets a genuine paste event):

- `paste-as-table` (proof, fails without the mod): pastes a 3 x 4 table with a header, text and numbers (as Google Sheets copies it, text and HTML), then an Excel-style copy (Windows line ends, trailing line end, empty top-left and inner cells). For each, the saved drawing must hold one rectangle per cell in an aligned grid (same top and height per row, same left and width per column, neighbours touching), the text bound inside each cell must equal the cell value in row/column order, unwrapped and inside the cell, empty cells must have no text, and all elements of one table must share one group (two tables, two groups). After a reload the drawing is the same and the app's own *Export image > SVG* shows every cell value. Paste must not open the chart dialog.
- `other-pastes-unchanged` (guard): one line of text, three lines of text, a single tab-separated row, numeric two-column data (the chart dialog must appear with its two previews; the bar chart is inserted) and two copied Excalidraw elements. The resulting elements (type, size, text, binding, grouping) must equal what stock v0.18.1 produced with the same script (recorded in `checks/stock-paste.json`).
- The app's own tests (`modjolt test`: 7 vitest files, 136 tests, covering charts, clipboard parsing, paste, context menu, the element-skeleton converter and history) pass with the mod, with no new failures against untouched v0.18.1.

**Limits**

- Tab-separated text only. Comma-separated text, Markdown tables and HTML-only tables are not turned into tables (comma text is too often ordinary prose).
- Data that stock Excalidraw treats as a chart (one or two columns, one of them numbers, e.g. labels and values) keeps opening the chart dialog; there is no "paste as table" choice in that dialog. Tables of three or more columns, or of text only, become tables.
- A cell that contains a line break (Excel quotes it) makes the rows uneven, so that paste falls back to plain text.
- The table is a group of shapes, not a table object: adding a row or column, or resizing one column, is done by hand (ungroup, move, duplicate).
- Cell text is centred; numbers are not right-aligned. Collaboration rooms and Excalidraw+ were not tested.

## Get this feature

_No link to this mod has been added yet, so there is no request to paste. Its author adds one when they publish it (`modjolt export paste-table --url <its GitHub address, pinned to a commit>`)._

## What changes

- `packages/excalidraw/clipboard.ts`
- `packages/excalidraw/components/App.tsx`
- `packages/excalidraw/table.ts`

## Compatibility and verification

| Field | Value |
|---|---|
| Upstream source | https://github.com/excalidraw/excalidraw.git |
| Base / mod version | v0.18.1 (`a2ec2889babf`) / mod `f08c9f3f9555` |
| Last tested | VERIFIED on v0.18.1 · darwin-arm64 · Node 22.22.1 · 2026-12-12 |
| Behavioral checks | `paste-as-table` (fail without the mod, pass with it); guards: `other-pastes-unchanged` (must not change) |
| Application regression coverage | `modjolt test` run by the author on 2026-12-12: 7 relevant test files (136 tests) pass, no failures added against untouched v0.18.1 |
| Runtime | `modjolt use --link` gives you a command that runs the last verified copy |
| Permissions and trust | Someone else's code. Nothing of it runs before your own approval. Its checks, dependency install and build then run in the macOS sandbox: your home folder, other projects and drives closed, writes only inside the app copy, no network (the dependency download alone reaches package registries, with no install scripts). The app then runs with your own rights |
| Dependencies | none |

Author-reported evidence; your agent runs every check again on your copy before the mod is used. A passing check proves the behaviour it tests, not that the code is safe or bug-free. This is not a security certification.

## Make it yours

```text
Extend this mod with my idea: <your idea>. Keep paste-table as a pinned parent, verify my new behavior independently and prepare my extension for sharing without publishing it yet.
```

## Update or remove

Ask your agent to update excalidraw/excalidraw or remove this mod. An update carries the mod to the new release and checks it again; if it cannot be made green, your copy stays as it was. `modjolt undo` goes back one step. This covers the app's code only; data the app stored while the mod ran stays.

## Credits and license

- Excalidraw is made by the Excalidraw authors and contributors (MIT). The request is #3762 by ferminrp.
- Prior work on the same request: excalidraw#6133 (nicodeheza, 2023, still open: a Table button in the paste dialog) and excalidraw#11162 (SAY-5, closed: TSV paste as a table). This mod takes the same direction with a smaller change. In #4847, DanielJGeiger outlined a frame-based table design and Austin1serb made an external table-maker tool.
- Upstream: [excalidraw/excalidraw](https://github.com/excalidraw/excalidraw.git), MIT; its notice: [UPSTREAM-LICENSE](UPSTREAM-LICENSE). The code change is a modification of excalidraw/excalidraw and is shared under its licence.
- This mod: ModJolt
- Independent mod, not endorsed by the excalidraw/excalidraw project. Made with ModJolt (this line may be removed; licence notices stay).
