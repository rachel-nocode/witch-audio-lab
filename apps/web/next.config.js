import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";
import { PLUGINS } from "./plugins.mjs";

// Each plugin is its own app, served by this site at /<plugin-name>.
// In development the plugin's own dev server handles it, for live reload.
// In a build, scripts/copy-plugins.mjs copies the plugin's files into public/.
/** @type {(phase: string) => import('next').NextConfig} */
export default function nextConfig(phase) {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;
  return {
    async redirects() {
      return PLUGINS.filter(({ was }) => was).map(({ name, was }) => ({
        source: `/${was}/:path*`,
        destination: `/${name}/:path*`,
        permanent: true,
      }));
    },
    async rewrites() {
      return PLUGINS.flatMap(({ name, devPort, home }) => {
        const page = isDev
          ? `http://localhost:${devPort}/${name}/`
          : `/${name}/index.html`;
        return [
          ...(home ? [{ source: "/", destination: page }] : []),
          { source: `/${name}`, destination: page },
          ...(isDev
            ? [{ source: `/${name}/:path*`, destination: `${page}:path*` }]
            : []),
        ];
      });
    },
  };
}
