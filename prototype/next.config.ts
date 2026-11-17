import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { vercelBuildError } from "./lib/production-guard.ts";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
};

// `next build` stops on Vercel: this prototype has no login and must never be
// deployed (#46). proxy.ts also refuses requests in any production server.
export default function config(phase: string): NextConfig {
  const error = phase === PHASE_PRODUCTION_BUILD ? vercelBuildError(process.env) : null;
  if (error) throw new Error(error);
  return nextConfig;
}
