# Island Batch

An experimental, offline browser-based mass Mii importer for **Tomodachi Life: Living the Dream** on Nintendo Switch. The standalone HTML initializes new residents in empty slots and imports multiple ShareMii-compatible `.ltd` files at once. Designed for JKSV backups, including UGC facepaint textures.

## Use

1. Back up your island with JKSV. Do not use your only copy.
2. Open `index.html` locally in a recent Chromium-based browser, or serve it with GitHub Pages.
3. Choose the complete save folder or a ZIP containing a single `Player.sav`, `Mii.sav`, `Map.sav` and optional `Ugc/` folder.
4. Choose one or more `.ltd` files or a ZIP of them. Preview their destination slots. Remove any files you do not want.
5. Confirm you have a backup, then click **Import Miis**.
6. Download the patched ZIP, extract it into a **new** JKSV backup folder, and restore that copy only after checking it. Keep your original backup available.

The tool keeps existing occupied slots, uses empty slots only, and refuses to exceed 70 residents. It initializes the same resident fields used by the cited upstream editor, then applies the supplied character and supported personal data through the published codec. It copies facepaint textures, writes the two modified save files, and reopens the result to verify population and original resident names and appearances. Map.sav is passed through unchanged. Version 1 share files do not contain the personal data of later formats.

**Limitations:** This is an early experimental release. House allocation is not automated; new residents have no assigned house. Relationships involving new residents are initialized using upstream defaults, not imported memories. Actual in-game behavior and additional game/save revisions still need testing. If your save has stale facepaint references or an existing texture would be overwritten, the importer stops. Only ZIP formats using stored or deflate compression are supported (512 MiB expanded limit). Use the folder picker if ZIP reading fails. No file is written back to the source folder. Every export is a new copy.

## Offline architecture

`index.html` embeds the application and vendored JavaScript modules using an import map. It requires no backend, server, runtime install, CDN, telemetry, or network access. It does require a modern browser supporting ES modules, import maps, File APIs, and DecompressionStream for deflated ZIP imports.

## Publish with GitHub Pages

- Extract the project archive into a new folder.
- Create a public GitHub repository (for example, `island-batch`) and upload the contents of the **project** folder — including `index.html`, `src/`, `vendor/`, `LICENSE`, and `README.md`.
- In the repository settings, enable Pages from the main branch and root directory.
- Do not upload your personal save archives, Mii collection, or patched save.

This archive is source-ready. No account, repository, or website is created automatically.

## Build from source

Node.js 24 or later is required to rebuild the embedded HTML. No npm installation is necessary; all used dependencies are included as source code.

```sh
node build.mjs
```

`build/` is generated local test output. Only the generated `index.html` and the source trees are required for publication.

## Tests

After building, use private test inputs located **outside** the public project:

```sh
node tests/import-test.mjs /path/to/save.zip /path/to/collection.zip /path/to/test-output.zip
node --experimental-vm-modules tests/embedded-ui-test.mjs /path/to/save.zip /path/to/collection.zip
```

The first test checks valid share parsing, actual bulk processing, population after reopening the exported archive, original resident data, exact Map.sav bytes, facepaint sidecars, and rejection of invalid files or capacity overflow. The second test checks the shipped HTML's embedded module graph and event wiring in a simulated DOM.

On the initial private test, 68 valid shares became 68 additional residents (69 total), including 62 with facepaint (124 texture sidecars); the original resident's name, appearance, level and housing reference were preserved. The embedded UI simulation passed. A real Chromium rendering test was not completed because the execution environment lacked its browser binary; no console hardware test has been performed. An optional Playwright browser smoke test is included for an environment with Playwright and Chromium installed:

```sh
python tests/browser_test.py /path/to/save.zip /path/to/collection.zip /path/to/test-output.zip
```

## Credits and license

- Save reader/writer, schema and ShareMii codec: [Alexis Lours and ltd-save-editor contributors](https://github.com/alexislours/ltd-save-editor/tree/d2afc2cf8774374e8f5365d15130a1e4fa5cc1d5), including `@alexislours/ltd-savedata` 1.0.2 and `@alexislours/ltd-sharemii` 1.1.0. The required source files from commit `d2afc2cf8774374e8f5365d15130a1e4fa5cc1d5` are preserved under `vendor/packages/`.
- Resident initialization adapted from that commit's `src/lib/mii/ownership/addMii.ts`, `relations.ts`, and `populated.ts`. The initializer uses the incoming share's appearance instead of packaging a default game character.
- Original ShareMii file format: [Star-F0rce](https://github.com/Star-F0rce/ShareMii).
- Island Batch interface, integration, offline build process and tests are new code.

Distributed under **GNU Affero General Public License v3.0 or later**; see LICENSE. Keep the source code and attribution with redistributed builds.

Unofficial fan-made project. Tomodachi Life: Living the Dream and Mii belong to Nintendo. This tool is not affiliated with or endorsed by Nintendo.
