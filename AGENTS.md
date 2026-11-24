# Repository Guidelines

## Project Structure

- `index.html` is the static RICF-1 v2 chart editor. Its styles live in `css/style.css`, and `js/vendor/` holds the editor's JSZip and Material Symbols assets.
- `js/` contains the browser scripts. Start with `state.js` for chart state and validation, `math.js` for timing, `renderer.js` for Canvas drawing, and `gimmicks.js` for Pair, Flip, and Scramble rules. The editor and standalone `converter.html` share `js/chart_format.js`.
- `old-editor/` contains the v1 editor. Tests and chart fixtures live in `tests/` and `tests/fixtures/`.

## Build and Development

- Run `python -m http.server 5500` from the root and open `http://127.0.0.1:5500/`. The web editor runs directly from its source files.

## Coding Style

Use two-space indentation, camelCase for functions and variables, and UPPER_SNAKE_CASE for shared constants. Follow the surrounding formatting. Keep browser scripts in dependency order in `index.html`. Consult [the v2 chart contract](Pair_Flip_Chart_Contract_v2.md) before changing import, export, or lane rules. Input lanes are `0`–`5`, and lane `6` is reserved for Scramble.

## Testing

- Run `node --test --test-isolation=none tests/timing.test.js tests/gimmicks.test.js` from the root. Use Node's built-in test runner, descriptive test names, and `*.test.js` filenames. The repository sets no coverage threshold.
- Run `node tests/pair-flip-browser-smoke.js` for v2 or `node tests/browser-smoke.js` for v1. Set `CHROME_PATH` if Chrome is installed outside its default Windows path.
- Run `node tests/audit-high-fixture.js` to validate the dense chart fixture.

## Commits and Pull Requests

Recent commits use descriptive Japanese subjects, such as `Pair/Flip 譜面仕様と編集 UI を実装`. Summarize what changed in the subject. In pull requests, describe the affected workflow, list the checks you ran, link related issues when available, and include screenshots for visible UI changes.
