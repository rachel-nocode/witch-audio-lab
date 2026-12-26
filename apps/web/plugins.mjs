// Every plugin app the directory site serves at /<name>.
// devPort is the plugin's own Vite dev server, used for live reload in development.
// was is the name it had before. Links to that name lead to the new one.
// home marks the app that opens at the site's own address, /.
export const PLUGINS = [
  { name: "practice-room", devPort: 3001 },
  { name: "found", devPort: 3002 },
  { name: "veritas-8", devPort: 3008 },
  { name: "hex-pad", devPort: 3005 },
  { name: "ghost-choir", devPort: 3006 },
  { name: "sigil-booth", devPort: 3003 },
  { name: "witch-audio", devPort: 3004, was: "isomer", home: true },
];
