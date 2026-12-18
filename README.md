# Excalidraw: paste spreadsheet data as a table

<!-- modjolt:generated start -->
<img src="images/modjolt-mark.png" alt="ModJolt" width="160">

**Official [ModJolt](https://github.com/modjolt/modjolt) mod.** ModJolt: you describe the feature you want in an app, Claude Code builds it, and ModJolt keeps it working when the app updates. Not endorsed by the Excalidraw project.

![Two tables pasted from spreadsheet data](images/after-two-tables.png)

**Try it now, nothing to install:** download [`excalidraw-5-mods.html`](https://github.com/modjolt/modjolt/releases/download/most-wanted-demo-1/excalidraw-5-mods.html) (8 MB) and open it in your browser. It is Excalidraw 0.18.1 with this mod and four others, and it works offline.

Copy cells from Google Sheets or Excel and paste them into [Excalidraw](https://github.com/excalidraw/excalidraw) **0.18.1** as a hand-drawn table.

**Asked for in** [excalidraw #3762](https://github.com/excalidraw/excalidraw/issues/3762) ([our answer](https://github.com/excalidraw/excalidraw/issues/3762#issuecomment-7650276464)), [excalidraw #4847](https://github.com/excalidraw/excalidraw/issues/4847) ([our answer](https://github.com/excalidraw/excalidraw/issues/4847#issuecomment-7802689017)).

## Install

**Runs on macOS.** Its checks need a browser, so they do not run on a Mac: ModJolt adds the mod and marks it NOT CHECKED ON THIS MAC. It also runs on Linux. Checked on Debian, in a virtual machine.

**1.** Once, in Claude Code:

```text
/plugin install modjolt --marketplace modjolt/modjolt
```

**2.** Paste:

```text
Give me Excalidraw with this exact mod: https://github.com/modjolt/excalidraw-paste-table/tree/abc77b35762e1803ba5049c1e8cb3db7e4361a65/paste-table and nothing else. Use ModJolt from its Claude Code plugin; if ModJolt is not installed, stop and ask me to run /plugin install modjolt --marketplace modjolt/modjolt first. Use a fresh copy of the excalidraw version the mod names. Show me what the mod changes and stop for my own approval before any third-party code runs. Then open the working app.
```

Nothing from the mod runs until you approve it in your own terminal. The link is pinned to commit `abc77b35762e1803ba5049c1e8cb3db7e4361a65`.

## What it does and does not do

Tab-separated data with at least 2 rows and 2 columns (what spreadsheets copy) becomes a grouped grid of rectangles with each cell's text inside. Data that opens Excalidraw's chart dialog today still does; plain text and copied elements paste as before. No CSV or Markdown tables, and it's a group of shapes, not a table object. Verified on v0.18.1 only. It answers [excalidraw#3762](https://github.com/excalidraw/excalidraw/issues/3762) (see also [#4847](https://github.com/excalidraw/excalidraw/issues/4847)); if Excalidraw ships tables, use the built-in feature. It changes your own local copy of Excalidraw, not excalidraw.com.

**Create.** Ask Claude to extend this mod and keep these checks. That stays on your machine until you share it.

**Share.** A mod you publish is a community mod under your name. It is not an official ModJolt mod.

## Checks and the tested code

| | Application runtime | Check record |
|---|---|---|
| macOS | Native. Installed, built and the feature tried on a Mac, 2026-12-15, with ModJolt 0.4.0-rc.6. | Its checks need a browser and do not run on a Mac when you add the mod. See Linux. |
| Linux | The app runs on Linux. | Debian 13 virtual machine. Code: Excalidraw v0.18.1, mod tree `abc77b35762e1803ba5049c1e8cb3db7e4361a65`. Evidence: `paste-table/images/after-two-tables.png` in that tree. Checks: `paste-as-table` and `other-pastes-unchanged`. |

Checked with Node.js 22. Yarn via Corepack. Builds the app before its checks.

## Licence

Independent mod, not endorsed by the Excalidraw project; the code change follows Excalidraw's MIT licence ([UPSTREAM-LICENSE](paste-table/UPSTREAM-LICENSE)); this repository's own files (checks, docs) are MIT ([LICENSE](LICENSE)).

Made with [ModJolt](https://github.com/modjolt/modjolt). Make the feature. Keep the change. Share the feature, not the fork.
<!-- modjolt:generated end -->
