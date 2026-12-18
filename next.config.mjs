/**
 * The site is exported as plain static files (./out) so it can be served by
 * GitHub Pages. On a project page the site lives under /<repo>, which the
 * deploy workflow passes in as NEXT_PUBLIC_BASE_PATH.
 */
/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
};
export default nextConfig;
