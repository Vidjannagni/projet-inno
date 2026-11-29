import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  oxc: {
    jsx: "automatic",
  },
  resolve: {
    alias: {
      "@/lib/ai": fileURLToPath(new URL("./src/lib/ai", import.meta.url)),
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    environment: "node",
  },
});
