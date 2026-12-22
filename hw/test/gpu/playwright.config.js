const { defineConfig } = require("@playwright/test");
module.exports = defineConfig({ testDir: ".", workers: 1, reporter: "line", outputDir: "/workspace/plans/hw9b-stormeye/gpu-out" });
