import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [
      // Next uses the package's empty react-server export. Mirror that marker
      // in Node-based service tests without weakening the production guard.
      {
        find: "server-only",
        replacement: fileURLToPath(
          new URL("./node_modules/server-only/empty.js", import.meta.url),
        ),
      },
      // Mirror the "@/*" path from tsconfig.json so pages and server actions
      // can be imported in tests.
      { find: /^@\//, replacement: fileURLToPath(new URL("./src/", import.meta.url)) },
    ],
  },
});
