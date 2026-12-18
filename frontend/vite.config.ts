import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const localServer = process.env.KP_DEV_BACKEND ?? "http://127.0.0.1:4175";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: {
    assetsDir: "kp-assets",
  },
  server: {
    proxy: {
      "/api": localServer,
    },
  },
});
