# @repo/home-link

The "Home" button every plugin shows, linking back to the DAW (`/`).
Every plugin must have one. The web build fails if a plugin's page is missing it.

## Add it to a plugin

1. Add `"@repo/home-link": "workspace:*"` to the plugin's `devDependencies`.
2. First line of the plugin's stylesheet:

   ```css
   @import "@repo/home-link/home-link.css";
   ```

3. Put the link at the start of the plugin's top bar:

   ```html
   <a class="home-link" href="/"><span>Home</span></a>
   ```

4. Match the plugin's look by setting any of these on `.home-link`:
   `--home-fg`, `--home-bg`, `--home-line`, `--home-accent`, `--home-radius`,
   `--home-font`, `--home-tracking`, `--home-case`, `--home-size`.

Below 600px wide (a folded phone) it shrinks to the house icon alone.
Hide it in views that must not show it, such as a stream overlay, with `display: none`.
