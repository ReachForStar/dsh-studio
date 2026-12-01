---
description: "Use model-facing Excalidraw whiteboard tools to read, edit, arrange, extend, and export the workspace drawings the Web canvas renders."
kind: "package-reference"
---

# @reachforstar/dsh-tool-excalidraw

English | [中文](README.zh.md)

## Summary

Use this package when an agent must inspect or change the drawings shown by the Web canvas: the default whiteboard, named drawings beside it, their elements, layout, embedded images, and exported SVG or PNG files. Every tool keeps scene and output paths inside the owning workspace and returns bounded summaries instead of unbounded scene data.

## Table of Contents

- [Use this package](#use-this-package)
- [Drawings and files](#drawings-and-files)
- [Tool surface](#tool-surface)
- [Security](#security)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Mount these tools in an agent preset whose sessions belong to a known workspace.

### When to choose it

Choose this package when the model and the Web canvas must edit the same workspace whiteboard: drawing a diagram, annotating an existing one, placing images, arranging a selection, or exporting the result. Avoid it when no Workspace registry is available, or when the call must render SVG/PNG on a host without Chrome or Chromium.

### Minimal configuration

```yaml
- id: tool-excalidraw
  name: '@reachforstar/dsh-tool-excalidraw'
```

The optional `chromePath` field names the Chrome/Chromium executable used for SVG, PNG and screenshot rendering; when omitted, the platform's usual locations are detected. The generated [tool catalog](../../../docs/tool-catalog.md#reachforstardsh-tool-excalidraw) owns the exact model-visible schemas.

The tools derive their target workspace from the calling agent's session: a session owned by a known workspace uses that workspace's path, otherwise the session cwd; a caller with neither is rejected with `EXCALIDRAW_NO_WORKSPACE`.

-----

<a id="drawings-and-files"></a>
## Drawings and files

The default drawing is `<workspace>/.dsh/excalidraw/scene.json` (`SCENE_RELATIVE`), the exact file the Web canvas tab renders through `@reachforstar/dsh-client-ui-polish`'s `/scene` routes. Named drawings live beside it at `<workspace>/.dsh/excalidraw/drawings/<id>.json`, so the model and the canvas edit one durable file per drawing.

A scene is the object Excalidraw persists: `elements`, `appState`, and optionally `files` (embedded image binaries keyed by file id). A drawing id is 1–64 letters, digits, `-` or `_`, starting with a letter or digit; reserved Windows device names and path separators are rejected.

| Boundary | Value |
| --- | --- |
| `excalidraw_read` full-JSON echo | 128 KB of UTF-8 bytes |
| `excalidraw_draw` / `excalidraw_element_create` elements per call | 256 |
| Canvas description | 300 elements or 64 KB, then truncated |
| Embedded images | 10 MiB per file; png, jpeg, gif, webp, svg |
| Screenshots | PNG only, 16 MiB written |
| Caller-supplied paths | rejected when they leave the workspace |

Defaults follow the drawing id: the default drawing exports to `.dsh/excalidraw/export.svg`, `.dsh/excalidraw/export.png` and `.dsh/excalidraw/export.excalidraw`, and screenshots to `.dsh/excalidraw/screenshot.png`; named drawings use `.dsh/excalidraw/exports/<id>.<ext>` and `.dsh/excalidraw/screenshots/<id>.png`.

-----

<a id="tool-surface"></a>
## Tool surface

Seventeen tools, all prefixed `excalidraw_`:

| Group | Tools |
| --- | --- |
| Scene | `excalidraw_read`, `excalidraw_write`, `excalidraw_draw`, `excalidraw_import`, `excalidraw_export` |
| Drawings | `excalidraw_create_drawing`, `excalidraw_get_drawing`, `excalidraw_update_drawing`, `excalidraw_delete_drawing`, `excalidraw_list_drawings` |
| Elements | `excalidraw_element_create`, `excalidraw_element_get`, `excalidraw_element_update`, `excalidraw_element_delete` |
| Layout | `excalidraw_layout` — align, distribute, group, ungroup, lock, unlock, duplicate |
| Media | `excalidraw_add_image`, `excalidraw_screenshot` |

Every drawing tool accepts an optional `drawing` argument; omitting it addresses the default drawing. Mutation results carry a bounded `previewSvg` unless the rendered preview exceeds 64 KB, so the Web canvas card can show a thumbnail without shipping the whole scene.

`excalidraw_export` writes SVG, PNG or a native `.excalidraw` document. SVG and PNG run Excalidraw's own exporter in a local headless Chrome, so hand-drawn texture, embedded images, font subsetting and wrapped text match the Web canvas; `.excalidraw` needs no browser.

-----

<a id="security"></a>
## Security

Scene, import, image and export paths resolve inside the calling workspace: a `path` argument with `..`, a leading `/`, or a backslash is rejected, and a symlinked ancestor that leaves the workspace is rejected after resolving the deepest existing ancestor. The tools use node's `fs/promises` with no shell involved, so a model-supplied path can never escape the workspace or reach a shell. Embedded images are size-checked before they are read into the scene, and their detected format must agree with the file extension.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`src/scene.ts` owns target resolution, the per-file in-process lock, atomic writes, scene reading and writing, the canvas description, import, export and screenshot orchestration, and the renderer seam. `src/elements.ts` owns raw element CRUD, the layout transforms and image intake; `src/drawings.ts` owns drawing management; `src/render.ts` drives the headless browser and serves the Excalidraw export bundle to its bridge page. `src/plugin/` registers the tools by group and resolves each target from the calling session.

Scene writes are atomic (temporary file then rename) and read-modify-write cycles on one scene file are serialized inside the process, so concurrent tool calls never interleave. The renderer starts lazily on the first SVG/PNG request and is released when the plugin fiber unloads.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Web GUI polish](../../client/ui-polish/README.md) — canvas tab, drawing selector and scene routes.
- [Workspace capability](../../workspace/workspace/README.md) — Workspace ownership and lookup.
- [Generated tool catalog](../../../docs/tool-catalog.md#reachforstardsh-tool-excalidraw) — exact tool schemas.

-----

<a id="model-experience"></a>
## Model Experience

### Tool schemas

#### What the model sees

The model sees the generated [`excalidraw_*` schemas](../../../docs/tool-catalog.md#reachforstardsh-tool-excalidraw): `excalidraw_read` returns a summary (visible element counts by type, text elements, theme), a compact element list and a structured `description` of the canvas, adding the complete scene JSON when it fits 128 KB; `excalidraw_write` overwrites one drawing from a complete scene JSON string; `excalidraw_draw` adds or replaces shapes from a high-level description (`type`, position, size, optional text/points/styling) and fills every rendering field Excalidraw needs, including a bound text element for a labelled container; `excalidraw_element_*` read and patch raw elements; `excalidraw_layout` transforms a selection (`align-left` … `duplicate`) and remaps duplicated groups, labels and arrow bindings; `excalidraw_import` replaces a drawing from a workspace `.excalidraw` file; `excalidraw_export` writes SVG, PNG or `.excalidraw`; `excalidraw_add_image` embeds an image file as a native image element; `excalidraw_screenshot` renders a PNG.

#### Token effect

Per call: bounded summaries and refusal strings; the full scene JSON appears only under a 128 KB cap, and writes echo counts rather than content. No prompt section is registered.

#### KV Cache effect

None. The tools register no system-prompt guidance; their schemas are static per deployment.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Browser requirement** — `excalidraw_export` for `svg`/`png` and `excalidraw_screenshot` need a local Chrome/Chromium; without one they fail with `EXCALIDRAW_RENDER_UNAVAILABLE` instead of degrading the output.
- **Flat preview** — the `previewSvg` thumbnail is a flat node-side render; hand-drawn texture, images and wrapped text appear only in a real export.
- **Workspace requirement** — a call without an owning agent session in a workspace is rejected.
- **Single-process locking** — concurrent writers in different processes remain last-writer-wins.
- **Canvas files round-trip** — embedded images reach the Web canvas only when the canvas saves the scene with its `files`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

The renderer module is excluded from the unit coverage lane because it drives a real browser; `tests/excalidraw-render.chrome.spec.ts` exercises it whenever a Chrome/Chromium is installed.

</details>
