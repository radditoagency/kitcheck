# Rules

Every rule has an id, a default severity and a short reason it exists. Change any severity in `.kitcheckrc.json` or with `--rule <id>=<severity>`, where severity is `off`, `info`, `warning` or `error`.

Pointers in messages and JSON output are [JSON Pointers](https://www.rfc-editor.org/rfc/rfc6901), so `/content/0/elements/2` means "the third child of the first top-level element".

## Files and formats

### `json/invalid` (error)

The file is not valid JSON. The report gives the line and column where parsing stopped. Common causes: a trailing comma, a file cut off during download, or a template edited by hand or by an AI tool.

### `format/unknown` (error)

You named a file on the command line that KitCheck does not recognise. KitCheck understands:

| Format | How KitCheck spots it |
| --- | --- |
| Library export | An object with a `content` array. Made by **Templates > Saved Templates > Export**. |
| Copied elements | An object with `"type": "elementor"` and an `elements` array. Made by copy-paste and section libraries. |
| Element data | An array of elements, the shape of the `_elementor_data` post meta. |
| Kit manifest | A `manifest.json` file. |

Inside folders and ZIP files, other JSON files (such as `site-settings.json`) are skipped without a report.

### `input/unreadable` (error)

A path does not exist, or a ZIP file is damaged, encrypted or uses ZIP64 or an unusual compression method.

## Structure

### `structure/empty` (warning)

The file has no elements. Importing it creates an empty template, which usually means the export went wrong.

### `structure/element` (error)

An item in an `elements` list is not an object, has no `elType`, or has an `elements` value that is not an array. Elementor skips or fails on these.

### `structure/unknown-type` (warning)

The `elType` is not `section`, `column`, `container`, `widget` or an Atomic type starting with `e-`.

### `structure/widget-type` (error)

A widget has no `widgetType`, so Elementor does not know what to render.

### `structure/nesting` (error)

The classic layout model has strict rules:

- Columns only sit inside sections.
- Sections only contain columns.
- Templates start with sections or containers, not bare widgets. Copied elements and global widget templates are the exceptions.

Breaking these rules usually comes from hand-edited or generated JSON, and Elementor shows broken or missing layout after import.

### `structure/widget-children` (warning)

A widget has child elements but is not a nested widget (such as Nested Tabs, Nested Accordion, Mega Menu or Off-Canvas). Elementor ignores the children. Addon widgets are skipped because some addons nest elements.

### `structure/settings` (error)

`settings` must be an object. An empty array is accepted, because PHP exports an empty object that way.

## Ids

### `ids/missing` (error)

Elementor uses ids to attach styles and to find elements while editing.

### `ids/duplicate` (error)

Two elements in one file share an id. Styles and edits for one then apply to the other. This often happens when JSON is duplicated by hand.

### `ids/format` (warning)

Elementor ids are short strings such as `3f2a9c1`. Ids with spaces or symbols can break the CSS selectors Elementor generates.

## Dependencies

### `deps/pro` (warning)

The file uses something that needs Elementor Pro:

- Pro widgets, such as Form, Posts, Nav Menu, Loop Grid and the Theme Builder widgets.
- WooCommerce Builder widgets (`woocommerce-*`).
- Theme Builder template types: header, footer, single, archive, popup, loop item and so on.
- Dynamic tags (`__dynamic__` settings).
- Sticky positioning and motion effects.

Pass `--pro` (or set `"pro": true`) when the site has Pro.

### `deps/addon` (warning)

The widget is not part of Elementor or Elementor Pro, so an addon plugin must be active. KitCheck names the plugin when the widget prefix is a well-known one (for example `eael-` for Essential Addons). Add widgets you know are installed to `knownWidgets` or `knownWidgetPrefixes`.

### `compat/target` (error)

Only runs when you set `--target`. Reports features newer than that version:

| Feature | Needs |
| --- | --- |
| Flexbox containers | 3.6.0 |
| Atomic (Elementor 4) elements | 4.0.0 |

## Assets and links

### `assets/external` (warning)

An image, video, font, Lottie file or other media file loads from another site. Elementor downloads remote images during import, so if the demo site is gone, slow or blocks the request, the image is missing afterwards. Elementor's own placeholder image is ignored. Allow your own CDN with `--allow-host`.

### `assets/insecure` (warning)

A URL uses `http://`. Browsers block insecure media on https pages and show warnings for insecure forms.

### `links/dev-host` (warning)

A URL points at a site only you can reach: `localhost`, private IP addresses, `.local`, `.test`, `.localhost`, `.lan`, `.internal` and `.invalid` domains, and hosts that start with `staging.` or `stage.`.

## Safety

### `security/script` (warning)

Settings contain a `<script>` tag, an inline event handler such as `onclick=`, or a `javascript:` link. These are sometimes intended (tracking snippets in an HTML widget), but in a template from someone else they deserve a look, because they run for every visitor.

## Library exports

These only apply to files exported from the Elementor library (they have a `version` key).

### `meta/title` (warning)

No title, so the template imports as "(no title)".

### `meta/type` (warning)

No template type, or one Elementor does not know.

## Template kits

These run on `manifest.json` files that list templates the way Envato template kits do (`templates` as an array with `source` and `screenshot` paths). Elementor's own kit exports list templates differently and are skipped by the first two rules.

### `kit/missing-file` (error)

The manifest lists a template file that is not in the kit. Importing the kit fails or silently skips that template.

### `kit/screenshot` (warning)

The manifest lists a screenshot that is not in the kit.

### `kit/plugins` (warning)

Templates use Elementor Pro, but the manifest's `required_plugins` (or `plugins`) list does not include it. Or templates use addon widgets, but the list has no plugins besides Elementor.
