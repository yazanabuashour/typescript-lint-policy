import type { ESTree } from "@oxlint/plugins"
import { defineRule } from "@oxlint/plugins"

type RuntimeFunction = ESTree.ArrowFunctionExpression | ESTree.Function

interface RuntimeTypeofOptions {
  readonly allowInTypeGuards?: boolean
}

function isRuntimeFunction(node: ESTree.Node): node is RuntimeFunction {
  return (
    node.type === "ArrowFunctionExpression" ||
    node.type === "FunctionDeclaration" ||
    node.type === "FunctionExpression"
  )
}

function isInsideTypeGuard(node: ESTree.Node): boolean {
  let current: ESTree.Node | null = node.parent

  while (current !== null && current.type !== "Program") {
    if (isRuntimeFunction(current)) {
      return current.returnType?.typeAnnotation.type === "TSTypePredicate"
    }

    current = current.parent
  }

  return false
}

/** Return whether typeof safely probes for the existence of a possibly absent binding. */
function isExistenceProbe(node: ESTree.UnaryExpression): boolean {
  const parent = node.parent

  if (parent.type !== "BinaryExpression") return false

  if (
    parent.operator !== "===" &&
    parent.operator !== "!==" &&
    parent.operator !== "==" &&
    parent.operator !== "!="
  )
    return false
  const other = parent.left === node ? parent.right : parent.left

  return other.type === "Literal" && other.value === "undefined"
}

/** Disallow runtime typeof checks that narrow unparsed values instead of decoding them. */
export const noRuntimeTypeofRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow runtime typeof checks; external values must be decoded into meaningful types at their I/O boundary.",
    },
    messages: {
      runtimeTypeof:
        "A `typeof` check narrows a representation without establishing its contract. Parse input at its I/O boundary, then branch on the domain value.",
    },
    schema: [
      {
        type: "object",
        properties: {
          allowInTypeGuards: { type: "boolean" },
        },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{ allowInTypeGuards: false }],
  },
  createOnce(context) {
    return {
      UnaryExpression(node) {
        if (node.operator !== "typeof" || isExistenceProbe(node)) return

        // SAFETY: Oxlint validates options against the rule schema before createOnce.
        const [option] = context.options as readonly RuntimeTypeofOptions[]

        if (option?.allowInTypeGuards === true && isInsideTypeGuard(node))
          return

        context.report({ node, messageId: "runtimeTypeof" })
      },
    }
  },
})
