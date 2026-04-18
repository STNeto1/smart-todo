import { defineConfig } from "@hey-api/openapi-ts";

export default defineConfig({
  input: "http://localhost:4000/api/docs-json",
  output: "lib/api",
  plugins: [
    {
      name: "@hey-api/client-fetch",
      runtimeConfigPath: "../hey-api.ts",
    },
    "@hey-api/typescript",
    "@hey-api/sdk",
    "zod",
    {
      name: "@tanstack/react-query",
      queryOptions: true,
      mutationOptions: true,
      queryKeys: true,
    },
  ],
});
