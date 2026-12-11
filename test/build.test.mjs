import * as NodeAssert from "node:assert/strict"
import * as NodeChildProcess from "node:child_process"
import * as NodeFS from "node:fs"
import * as NodeOS from "node:os"
import * as NodePath from "node:path"
import * as NodeTest from "node:test"
import { fileHashes, root } from "../scripts/integrity.mjs"

function copyProducer(producer) {
  for (const entry of [
    "src",
    "scripts",
    "dist",
    "tsconfig.json",
    "package.json",
    "package-lock.json",
  ]) {
    NodeFS.cpSync(NodePath.join(root, entry), NodePath.join(producer, entry), {
      recursive: true,
    })
  }

  NodeFS.symlinkSync(
    NodePath.join(root, "node_modules"),
    NodePath.join(producer, "node_modules"),
    "dir",
  )
}

NodeTest.test(
  "build publication preserves prior output on failure",
  (context) => {
    // Build paths derive from import.meta.url, which Node resolves through symlinks such as macOS /var.
    const temporary = NodeFS.realpathSync(
      NodeFS.mkdtempSync(
        NodePath.join(NodeOS.tmpdir(), "lint-policy-build-test-"),
      ),
    )

    context.after(() =>
      NodeFS.rmSync(temporary, { recursive: true, force: true }),
    )
    const producer = NodePath.join(temporary, "producer")

    copyProducer(producer)
    const destination = NodePath.join(producer, "dist")
    NodeFS.writeFileSync(
      NodePath.join(destination, "stale.js"),
      "previous output",
    )
    const before = fileHashes(destination)
    const preload = NodePath.join(temporary, "fail-publication.mjs")

    for (const failRollback of [false, true]) {
      NodeFS.writeFileSync(
        preload,
        `import fs from "node:fs"
import path from "node:path"
import { syncBuiltinESMExports } from "node:module"
const rename = fs.renameSync
fs.renameSync = (source, destination) => {
  if (destination === ${JSON.stringify(destination)} &&
      (path.basename(source) === "dist" || ${failRollback})) {
    throw new Error("injected " + path.basename(source) + " rename failure")
  }
  return rename(source, destination)
}
syncBuiltinESMExports()
`,
      )

      const result = NodeChildProcess.spawnSync(
        process.execPath,
        ["--import", preload, NodePath.join(producer, "scripts/build.mjs")],
        { encoding: "utf8" },
      )

      NodeAssert.equal(result.status, 1, result.stdout + result.stderr)
      NodeAssert.match(result.stderr, /injected dist rename failure/u)

      const staging = NodeFS.readdirSync(producer).filter((entry) =>
        entry.startsWith(".lint-policy-build-"),
      )

      if (failRollback) {
        NodeAssert.match(result.stderr, /injected previous rename failure/u)
        NodeAssert.match(result.stderr, /previous build retained at/u)
        NodeAssert.equal(staging.length, 1)
        const previous = NodePath.join(producer, staging[0], "previous")
        NodeAssert.ok(result.stderr.includes(previous), result.stderr)
        NodeAssert.equal(NodeFS.existsSync(destination), false)
        NodeAssert.deepEqual(fileHashes(previous), before)
        NodeFS.renameSync(previous, destination)
        NodeFS.rmSync(NodePath.join(producer, staging[0]), {
          recursive: true,
          force: true,
        })
      } else {
        NodeAssert.deepEqual(staging, [])
        NodeAssert.deepEqual(fileHashes(destination), before)
      }
    }

    NodeChildProcess.execFileSync(process.execPath, [
      NodePath.join(producer, "scripts/build.mjs"),
    ])
    NodeAssert.equal(
      NodeFS.existsSync(NodePath.join(destination, "stale.js")),
      false,
    )
    NodeAssert.equal(
      NodeFS.existsSync(NodePath.join(destination, "config.js")),
      true,
    )
    NodeAssert.deepEqual(
      NodeFS.readdirSync(producer).filter((entry) =>
        entry.startsWith(".lint-policy-build-"),
      ),
      [],
    )
  },
)

NodeTest.test(
  "installed package typechecks and runs project and Effect rules through node_modules",
  (context) => {
    const temporary = NodeFS.mkdtempSync(
      NodePath.join(NodeOS.tmpdir(), "lint-policy-consumer-"),
    )

    context.after(() =>
      NodeFS.rmSync(temporary, { recursive: true, force: true }),
    )

    const manifest = JSON.parse(
      NodeFS.readFileSync(NodePath.join(root, "package.json"), "utf8"),
    )

    const installed = NodePath.join(temporary, "node_modules", manifest.name)

    for (const entry of ["package.json", "dist"]) {
      NodeFS.cpSync(
        NodePath.join(root, entry),
        NodePath.join(installed, entry),
        { recursive: true },
      )
    }

    for (const name of Object.keys(manifest.peerDependencies)) {
      const dependency = NodePath.join(temporary, "node_modules", name)
      NodeFS.mkdirSync(NodePath.dirname(dependency), { recursive: true })
      NodeFS.symlinkSync(
        NodePath.join(root, "node_modules", name),
        dependency,
        "dir",
      )
    }

    NodeFS.writeFileSync(
      NodePath.join(temporary, "package.json"),
      '{"type":"module"}',
    )
    const configPath = NodePath.join(temporary, "oxlint.config.ts")
    NodeFS.writeFileSync(
      configPath,
      `import policy, { effectConfig } from "@yazanabuashour/oxlint-config"
import { defineConfig } from "oxlint"
export default defineConfig({ extends: [policy, effectConfig] })
`,
    )
    NodeFS.writeFileSync(
      NodePath.join(temporary, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          module: "NodeNext",
          target: "ES2024",
          types: [],
        },
        include: ["oxlint.config.ts"],
      }),
    )
    NodeChildProcess.execFileSync(
      NodePath.join(root, "node_modules/.bin/tsc"),
      ["--noEmit", "-p", NodePath.join(temporary, "tsconfig.json")],
      { encoding: "utf8" },
    )

    const sourcePath = NodePath.join(temporary, "fixture.ts")

    const lint = (source) => {
      NodeFS.writeFileSync(sourcePath, source)

      return NodeChildProcess.spawnSync(
        NodePath.join(root, "node_modules/.bin/oxlint"),
        ["--config", configPath, sourcePath],
        { cwd: temporary, encoding: "utf8" },
      )
    }

    const rejected = lint(
      'import { makeService } from "./service";\nexport const value = Reflect.get({}, "value");\nexport const service = makeService(value);\n',
    )

    NodeAssert.equal(rejected.status, 1, rejected.stdout + rejected.stderr)
    NodeAssert.match(rejected.stdout, /no-reflect-get/u)
    NodeAssert.match(rejected.stdout, /no-service-constructor-imports/u)

    const accepted = lint("export const value = 1;\n")
    NodeAssert.equal(accepted.status, 0, accepted.stdout + accepted.stderr)
  },
)
