import type { ESTree } from "@oxlint/plugins"
import { literalStringValue } from "../shared/ast.ts"

const equalityOperators = new Set(["==", "===", "!=", "!=="])

const broadEffectCatchMethods = new Set(["catch", "catchAll", "catchIf"])

export function isStringLiteral(
  node: ESTree.Node | null | undefined,
): node is ESTree.StringLiteral {
  return literalStringValue(node) !== null
}

export function isTagMember(
  node: ESTree.Node | null | undefined,
): node is ESTree.MemberExpression {
  return (
    node?.type === "MemberExpression" &&
    ((!node.computed &&
      node.property.type === "Identifier" &&
      node.property.name === "_tag") ||
      (node.computed &&
        isStringLiteral(node.property) &&
        node.property.value === "_tag"))
  )
}

export function tagMemberFromComparison(
  node: ESTree.BinaryExpression,
): ESTree.MemberExpression | undefined {
  if (!equalityOperators.has(node.operator)) return undefined

  if (isTagMember(node.left) && isStringLiteral(node.right)) return node.left

  if (isTagMember(node.right) && isStringLiteral(node.left)) return node.right

  return undefined
}

function isBroadEffectCatchCall(
  node: ESTree.Node | null | undefined,
): node is ESTree.CallExpression {
  return (
    node?.type === "CallExpression" &&
    node.callee.type === "MemberExpression" &&
    node.callee.object.type === "Identifier" &&
    node.callee.object.name === "Effect" &&
    !node.callee.computed &&
    node.callee.property.type === "Identifier" &&
    broadEffectCatchMethods.has(node.callee.property.name)
  )
}

/** Every nested function, including declarations, owns its own branches. */
export function isInsideBroadEffectHandler(node: ESTree.Node): boolean {
  let current = node.parent

  while (current !== null && current !== undefined) {
    if (current.type === "FunctionDeclaration") return false

    if (
      current.type === "ArrowFunctionExpression" ||
      current.type === "FunctionExpression"
    ) {
      return (
        isBroadEffectCatchCall(current.parent) &&
        current.parent.arguments.includes(current)
      )
    }

    current = current.parent
  }

  return false
}

export function isReasonTagMember(node: ESTree.MemberExpression): boolean {
  return (
    node.object.type === "MemberExpression" &&
    ((!node.object.computed &&
      node.object.property.type === "Identifier" &&
      node.object.property.name === "reason") ||
      (node.object.computed &&
        isStringLiteral(node.object.property) &&
        node.object.property.value === "reason"))
  )
}

export function propertyName(
  property: ESTree.ObjectProperty,
): string | undefined {
  if (!property.computed && property.key.type === "Identifier") {
    return property.key.name
  }

  return literalStringValue(property.key) ?? undefined
}

export function isMatchPatternObject(node: ESTree.ObjectExpression): boolean {
  const call = node.parent

  if (call?.type !== "CallExpression" || !call.arguments.includes(node))
    return false

  const callee = call.callee

  return (
    callee.type === "MemberExpression" &&
    callee.object.type === "Identifier" &&
    callee.object.name === "Match" &&
    !callee.computed &&
    callee.property.type === "Identifier" &&
    (callee.property.name === "when" || callee.property.name === "not")
  )
}
