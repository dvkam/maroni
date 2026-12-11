// Checks that a packaged desktop app contains the database module's native binary for its
// platform and architecture. A missing or foreign binary only shows when the app starts, where
// opening the database crashes it.
//
// Usage: node apps/desktop/scripts/check-native-module.mjs <resources dir> <platform> <arch>
// for example `dist/mac-arm64/Maroni.app/Contents/Resources darwin arm64`.
//
// The binary is chosen by node-gyp-build, the loader classic-level itself uses, asked for the
// given platform and architecture. Its file header then has to name that platform and
// architecture.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";

const elfMachines = { 0x3e: "x64", 0xb7: "arm64" };
const peMachines = { 0x8664: "x64", 0xaa64: "arm64", 0x14c: "ia32" };
const machOCpuTypes = { 0x01000007: "x64", 0x0100000c: "arm64" };

/** The platform and architectures a native binary was built for, read from its header. */
function describeBinary(data) {
  if (data.length >= 20 && data.readUInt32BE(0) === 0x7f454c46) {
    const machine = data[5] === 1 ? data.readUInt16LE(18) : data.readUInt16BE(18);
    return { platform: "linux", archs: [elfMachines[machine] ?? `ELF machine ${machine}`] };
  }
  if (data.length >= 64 && data.readUInt16LE(0) === 0x5a4d) {
    const header = data.readUInt32LE(0x3c);
    if (header + 6 <= data.length && data.readUInt32LE(header) === 0x00004550) {
      const machine = data.readUInt16LE(header + 4);
      return { platform: "win32", archs: [peMachines[machine] ?? `PE machine ${machine}`] };
    }
  }
  if (data.length >= 8 && data.readUInt32BE(0) === 0xcafebabe) {
    const count = data.readUInt32BE(4);
    const archs = Array.from({ length: count }, (_, index) => {
      const cpuType = data.readUInt32BE(8 + index * 20);
      return machOCpuTypes[cpuType] ?? `Mach-O CPU type ${cpuType}`;
    });
    return { platform: "darwin", archs };
  }
  if (data.length >= 8 && data.readUInt32LE(0) === 0xfeedfacf) {
    const cpuType = data.readUInt32LE(4);
    return { platform: "darwin", archs: [machOCpuTypes[cpuType] ?? `Mach-O CPU type ${cpuType}`] };
  }
  return { platform: "unknown", archs: [] };
}

function listNativeFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true }).filter(file => String(file).endsWith(".node"));
}

const [resourcesDir, platform, arch] = process.argv.slice(2);
if (!resourcesDir || !platform || !arch) {
  console.error("Usage: check-native-module.mjs <resources dir> <platform> <arch>");
  process.exit(2);
}

const moduleDir = join(resourcesDir, "app.asar.unpacked", "node_modules", "classic-level");
if (!existsSync(join(moduleDir, "package.json"))) {
  console.error(`::error::The packaged app has no unpacked classic-level at ${moduleDir}`);
  console.error(`Native binaries under ${resourcesDir}:`);
  for (const file of listNativeFiles(resourcesDir)) console.error(`  ${file}`);
  process.exit(1);
}

// The packaged app's own copy of node-gyp-build sits inside app.asar, which plain Node cannot
// read; the workspace installs the same locked version.
const loader = createRequire(import.meta.url).resolve("node-gyp-build");
let binary;
try {
  binary = execFileSync(
    process.execPath,
    [
      "-e",
      "process.stdout.write(require(process.argv[1]).path(process.argv[2]))",
      loader,
      moduleDir,
    ],
    {
      encoding: "utf8",
      env: { ...process.env, npm_config_platform: platform, npm_config_arch: arch },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
} catch (error) {
  console.error(`::error::No classic-level binary for ${platform}-${arch} in ${moduleDir}`);
  console.error(String(error.stderr ?? error));
  console.error(`Native binaries under ${moduleDir}:`);
  for (const file of listNativeFiles(moduleDir)) console.error(`  ${file}`);
  process.exit(1);
}

const found = describeBinary(readFileSync(binary));
const where = relative(resourcesDir, binary);
if (found.platform !== platform || !found.archs.includes(arch)) {
  console.error(
    `::error::${where} is built for ${found.platform} ${found.archs.join("+") || "(unknown)"}, ` +
      `not for ${platform} ${arch}`
  );
  process.exit(1);
}
console.log(`${where}: ${found.platform} ${found.archs.join("+")}, loads on ${platform} ${arch}`);
