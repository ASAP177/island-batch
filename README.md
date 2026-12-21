# Island Batch 0.3.0

[Open Island Batch online](https://asap177.github.io/island-batch/)

[Download the standalone HTML](https://github.com/ASAP177/island-batch/releases/download/v0.3.0/Island-Batch-0.3.0.html) · [Latest release](https://github.com/ASAP177/island-batch/releases/latest) · [Release notes](./CHANGELOG.md)

Experimental offline save tools for Tomodachi Life Living the Dream. Open index.html in a recent Chrome or Edge browser. No installation is required. No Switch testing has been performed.

## Level and home editor

Load a backup and tick Edit next to one or more existing residents. Search by name or slot and use Select visible to add all matches. The counter includes hidden selections. Clear selection before starting another group if necessary.

* Choose level 1–999 or progress 0–100%. Leave either blank to keep it. A level edit changes a stored number and does not simulate rewards or unlocks. The limits are editor choices based on observed data.
* Select two housed residents to swap single homes. With three or more, the first resident gets the second home, continuing in slot order and wrapping around. Empty homes can be assigned individually or automatically in ascending ID order. Moving out leaves the building empty. No new buildings are created. Shared or unrecognized homes are protected.
* Apply to selection stages the changes. Review the before and after list. Undo reverses a group. Reset edits clears level and housing changes. Deletion has separate controls. Keep a separate original and use the export button to generate a new ZIP. Reload the export to edit newly imported residents.
* Housing follows the location and room fields in the [community editor](https://github.com/alexislours/ltd-save-editor/blob/main/src/lib/map/residents/residents.svelte.ts). Houses and room decor stay on the map. The game may recalculate housing caches. Console behavior is unverified.

Run `node tests/batch.mjs backup.zip` with the same regression fixture used below.

## Use on a copy

1. Keep a separate original JKSV backup. Load a complete ZIP or folder with Player.sav, Mii.sav, Map.sav and all Ugc files. The app keeps the original in memory. Save original ZIP downloads those save files repacked under a single root.
2. Review the resident list and warnings. A leftover name with a zero appearance requires explicit repair. A linked house or paint reference blocks that repair. Check the displayed names before proceeding.
3. Optional deletion works individually or in groups. Search the roster and select the Delete boxes. Keep at least one existing resident. Only unhoused residents or recognized single-occupant homes are supported. Shared housing or shared paint blocks deletion. This changes relationships, family references, trouble targets, history, news, sort order, housing and exclusive face paint. The editor follows community source code and cannot guarantee cleanup of undocumented fields.
4. Choose .ltd Miis, .ltdc clothes or a ZIP. Deletion and repair happen before imports. Clothing uses separate Palette House slots and must be equipped in game. New residents use the first eligible vacancies and need houses in game. Each run starts from the loaded save. Reload your last export to build on it.
5. Review the changes, confirm the backup and approve any deletion or repair. Download the verified ZIP and extract into a new JKSV backup folder. Keep your original untouched.

## Validation limits

Resident checks cover appearance presence, Create ID variant and uniqueness on import. These ID rules are precautionary and may exclude legitimate shares. Existing suspect IDs are flagged, never rewritten. Clothing checks cover the supported ShareMii layout, metadata, three Zstandard frames and byte-identical re-export. Only the supported 60-byte clothing field/vector section with zero reserved vectors and textures with declared sizes is accepted. Exports reopen the ZIP and compare every file. None of these checks can certify that the game will accept a save.

## Rebuild and test

Use Node.js 24 with `node build.mjs`. No package installation is required. The build handles the numeric wire enum explicitly and uses strip mode for compatibility with newer Node releases. Node 26 has not been run here.

The management regression tests expect a private 68-resident fixture with leftover names at 42 and 46, independent homes and paint for residents 2 and 3, no custom clothing, a valid garment, and one new painted resident. No private inputs are included.

```sh
node tests/manage.mjs backup.zip garment.ltdc new.ltd
node --experimental-vm-modules tests/manage-ui.mjs backup.zip garment.ltdc new.ltd
CHROMIUM_PATH=/path/to/chromium python tests/manage_browser.py backup.zip garment.ltdc new.ltd
```

The UI simulation runs the embedded app in Node. The optional browser test requires Playwright. The older import-only tests use different fixtures.

## Credits and license

- Save reader/writer, schema and ShareMii codec: [Alexis Lours and ltd-save-editor contributors](https://github.com/alexislours/ltd-save-editor/tree/d2afc2cf8774374e8f5365d15130a1e4fa5cc1d5), including `@alexislours/ltd-savedata` 1.0.2 and `@alexislours/ltd-sharemii` 1.1.0. The required source files from commit `d2afc2cf8774374e8f5365d15130a1e4fa5cc1d5` are preserved under `vendor/packages/`.
- Resident initialization adapted from that commit's `src/lib/mii/ownership/addMii.ts`, `relations.ts`, and `populated.ts`. The initializer uses the incoming share's appearance instead of packaging a default game character.
- Original ShareMii file format: [Star-F0rce](https://github.com/Star-F0rce/ShareMii).
- Island Batch interface, integration, offline build process and tests are new code.

Distributed under **GNU Affero General Public License v3.0 or later**; see LICENSE. Keep the source code and attribution with redistributed builds.

Unofficial fan-made project. Tomodachi Life: Living the Dream and Mii belong to Nintendo. This tool is not affiliated with or endorsed by Nintendo.


- Resident removal adapts [LTD Save Editor](https://github.com/alexislours/ltd-save-editor/tree/main/src/lib/mii/ownership) deletion, relationship and reset routines, trouble fields and single-house eviction. News substitutions use the first remaining resident for repeatability.
- [fzstd](https://github.com/101arrowz/fzstd) by Arjun Barrett, MIT license in FZSTD-LICENSE.
