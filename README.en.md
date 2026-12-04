[简体中文](README.md) | **English**

# dsh-plugs

A collection of DSH (DeepSeek Harness) plugins: each subdirectory is an independent local plugin package that can be installed into a profile with `link:`. Plugins do not depend on each other and can be enabled separately.

Today it contains only the **UI extension plugin** (`ui/`); more capabilities will be added there.

## Plugins

| Directory | Package | Description | Status |
|-----------|---------|-------------|--------|
| [`ui/`](ui/) | `@local/account-balance` | DSH UI plugin collection; currently the account balance reading (composer footer) and a delete-session action in the session context menu (removes the on-disk log, irreversible), with more UI capabilities to come | Available |

- Each plugin supplies its own display title and description through `locale/*.json`; see [`ui/README.md`](ui/README.md) (Chinese + English).

## Layout

```text
dsh-plugs/
`- ui/                      UI extension plugin (DSH UI plugin collection)
   |- package.json          bundle manifest: dsh.bundle.patch + dsh.client
   |- cordis.patch.yml      the bundle row inserted into a profile
   |- index.js              Host half
   |- client.js             Client half (browser)
   |- locale/{zh,en}.json   title, description and UI strings
   |- icon.svg              plugin icon
   `- README.md             plugin guide (Chinese + English)
```

## Usage

1. Add the plugin package as a local dependency in the DSH profile's `package.json`, e.g. `"@local/account-balance": "link:<path-to-this-repo>/ui"`.
2. Add the package name to `dsh.profile.bundles` in the same file.
3. Run `pnpm install` in the profile, then refresh the page or restart DSH.

Plugins are plain ESM sources with no build step; `dsh.client` points at `./client.js` and is loaded by the DSH Client module.

## Adding a plugin

- Create a separate directory at the repo root (for example `ui-xxx/`) and follow the `ui/` layout: `package.json` (with `dsh.bundle.patch`, plus `dsh.client` and the `./client` export for UI plugins), `cordis.patch.yml`, `locale/*.json`, an icon and a README.
- Link that directory in the profile and add it to `dsh.profile.bundles`.
- Update the Plugins table above and both language versions of this README.

## Notes

- Every package here is a local private package (`private: true`) consumed through `link:`; nothing is published to npm.
- Each plugin keeps its title and description in its own `locale/*.json`; the root README is only an index.
