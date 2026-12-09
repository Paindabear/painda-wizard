# Hello example

This folder is a **config template only**. It shows every page and
branding field of `painda.config.ts` in one place.

`fake-payload/Hello.exe` is a fake file. `painda build` will skip past
validation, but the produced installer will not install a working app.
Use [`../demo-app`](../demo-app) for an end-to-end test with a real
Electron app.

```bash
# From the repo root, after `npm run build:all`:
node packages/wizard/dist/cli.js check -c examples/hello
```
