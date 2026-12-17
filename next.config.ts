import { execFileSync } from "node:child_process";
import type { NextConfig } from "next";

function buildCommitSha() {
  const deployedSha = process.env.NEXT_PUBLIC_BUILD_COMMIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA;
  if (deployedSha) return deployedSha;

  try {
    return execFileSync("git", ["rev-parse", "--verify", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

const commitSha = buildCommitSha();

function buildCommitMessage() {
  const message = process.env.NEXT_PUBLIC_BUILD_COMMIT_MESSAGE ||
    (commitSha === process.env.VERCEL_GIT_COMMIT_SHA ? process.env.VERCEL_GIT_COMMIT_MESSAGE : undefined);
  if (message?.trim()) return message.trim().split(/\r?\n/, 1)[0];
  if (!/^[a-f0-9]{7,64}$/i.test(commitSha)) return "";

  try {
    return execFileSync("git", ["show", "-s", "--format=%s", commitSha, "--"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_BUILD_COMMIT_SHA: commitSha,
    NEXT_PUBLIC_BUILD_COMMIT_MESSAGE: buildCommitMessage(),
  },
  serverExternalPackages: ["exceljs"],
  async redirects() {
    return [
      { source: "/icon", destination: "/icons/app-512.png?v=quipu", permanent: false },
      { source: "/apple-icon", destination: "/apple-icon.png", permanent: false },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "multimedia.bancocuscatlan.com",
        pathname: "/strapi-media/Tarjetas_VISA_MASTECARD_10_d9e065a424.png",
      },
      {
        protocol: "https",
        hostname: "multimedia.bancocuscatlan.com",
        pathname: "/strapi-media/U_No_clasica_369c77188d.jpg",
      },
      {
        protocol: "https",
        hostname: "multimedia.bancocuscatlan.com",
        pathname: "/strapi-media/U_No_Oro_75560d5e09.jpg",
      },
      {
        protocol: "https",
        hostname: "www.bancoagricola.com",
        pathname: "/multimedia/render/**",
      },
    ],
  },
};

export default nextConfig;
