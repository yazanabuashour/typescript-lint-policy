import * as NodeChildProcess from "node:child_process"
import * as NodeFS from "node:fs"
import * as NodePath from "node:path"
import { root } from "./integrity.mjs"

const temporary = NodeFS.mkdtempSync(NodePath.join(root, ".lint-policy-build-"))

const output = NodePath.join(temporary, "dist")

const previous = NodePath.join(temporary, "previous")

let preservePrevious = false

try {
  NodeChildProcess.execFileSync(
    NodePath.join(root, "node_modules/.bin/tsc"),
    ["-p", NodePath.join(root, "tsconfig.json"), "--outDir", output],
    { cwd: root, stdio: "inherit" },
  )

  const destination = NodePath.join(root, "dist")
  const hadPrevious = NodeFS.existsSync(destination)

  if (hadPrevious) NodeFS.renameSync(destination, previous)

  try {
    NodeFS.renameSync(output, destination)
  } catch (error) {
    if (hadPrevious) {
      try {
        NodeFS.renameSync(previous, destination)
      } catch (rollbackError) {
        preservePrevious = true
        throw new AggregateError(
          [error, rollbackError],
          `Build publication and rollback failed; previous build retained at ${previous}`,
          { cause: rollbackError },
        )
      }
    }

    throw error
  }
} finally {
  if (!preservePrevious)
    NodeFS.rmSync(temporary, { recursive: true, force: true })
}
