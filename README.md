# witch.audio

A pocket studio for techno, house and ambient, and its plugins.

Each plugin is its own Vite app in `apps/<name>`, served by the directory site (`apps/web`) at `/<name>`.
The home page is the DAW, `apps/witch-audio`. The shelf with all plugins is at `/plugins`.
The list of plugins lives in `apps/web/plugins.mjs`.

**Every plugin must have a Home link back to the DAW at `/`.** Use the shared one in
[`packages/home-link`](packages/home-link/README.md). The web build fails if a plugin is missing it.

## Run it

Needs Node 24 and pnpm.

```sh
pnpm install
pnpm dev      # everything, at http://localhost:3000
pnpm build
```

`apps/docs` and `packages/ui` are left over from the Turborepo starter.

## License

[AGPL-3.0-or-later](LICENSE), without any warranty. You may use, change and share this code. If you offer a changed version to others, also over a network, they must be able to get its source under the same license.

## Credits

- [Strudel](https://strudel.cc) and its sound engine superdough play the music (AGPL-3.0-or-later). `apps/witch-audio/vite.config.ts` changes superdough in a few places while building.
- [Polymer](https://plasticmind.com/labs/polymer/) by Jesse Gardner inspired the look (AGPL-3.0).
- [lamejs](https://www.npmjs.com/package/@breezystack/lamejs) writes the MP3 files (LGPL-3.0).
- Rajdhani and Share Tech Mono are the fonts (SIL Open Font License).

The site serves the full license texts of witch.audio's packages at `/witch-audio/licenses.txt`.
