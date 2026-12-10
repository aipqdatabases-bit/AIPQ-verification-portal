import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function config(phase: string): NextConfig {
  return {
    devIndicators: false,
    turbopack: { root: process.cwd() },
    ...(phase === PHASE_DEVELOPMENT_SERVER && process.env.AIPQ_UI_PREVIEW === "true" && {
      distDir: /^\d{4,5}$/.test(process.env.AIPQ_UI_PREVIEW_PORT ?? "") ? `.next-ui-preview-${process.env.AIPQ_UI_PREVIEW_PORT}` : ".next-ui-preview",
    }),
  };
}
