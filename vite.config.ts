import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  publicDir: false,
  build: {
    assetsDir: "",
    chunkSizeWarningLimit: 850,
    rollupOptions: {
      input: "dev.html",
      output: { manualChunks: { three: ["three"] } },
    },
  },
});
