/** @type {import('next').NextConfig} */
const isProd = process.env.NODE_ENV === "production";
const rawBasePath = process.env.NEXT_PUBLIC_BASE_PATH || process.env.BASE_PATH || "";
const normalizedBasePath = rawBasePath && rawBasePath !== "/" ? rawBasePath : ""; // 为空字符串或 '/repo'

const nextConfig = {
  reactStrictMode: true,
  output: "export", // 生成静态站点（out/），适配 GitHub Pages
  images: { unoptimized: true },
  basePath: normalizedBasePath || undefined,
  assetPrefix: normalizedBasePath ? `${normalizedBasePath}/` : undefined,
  experimental: {
    instrumentationHook: false,
  },
};

export default nextConfig;


