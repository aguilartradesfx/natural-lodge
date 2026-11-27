import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    // El manual vivía en /panel-guide antes de la plataforma.
    return [{ source: "/panel-guide", destination: "/guia", permanent: true }];
  },
};

export default nextConfig;
