import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Email libraries use Node sockets; keep them out of the bundler.
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer"],
};

export default nextConfig;
