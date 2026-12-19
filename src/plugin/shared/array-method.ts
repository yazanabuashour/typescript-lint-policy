import type { ESTree, SourceCode, Variable } from "@oxlint/plugins"
import { literalStringValue, unwrapExpression } from "./ast.ts"
import { resolveVariable } from "./scope.ts"

/** Resolve a local binding by scope, not by identifier spelling. */
export function resolveArrayBinding(
  sourceCode: SourceCode,
  node: ESTree.Node,
): Variable | null {
  const unwrapped = unwrapExpression(node)

  return unwrapped.type === "Identifier"
    ? resolveVariable(sourceCode, unwrapped)
    : null
}

/** Match a static method name (including computed string literals) against an allowed set without allocating on misses. */
export function matchArrayMethod(
  node: ESTree.Node,
  names: ReadonlySet<string>,
): { readonly name: string; readonly object: ESTree.Node } | null {
  node = unwrapExpression(node)

  if (node.type !== "MemberExpression") return null
  const property = node.property

  const name =
    !node.computed && property.type === "Identifier"
      ? property.name
      : node.computed
        ? literalStringValue(property)
        : null

  return name !== null && names.has(name) ? { name, object: node.object } : null
}

function isArrayAnnotation(type: ESTree.TSType): boolean {
  if (type.type === "TSArrayType" || type.type === "TSTupleType") return true

  if (type.type === "TSParenthesizedType")
    return isArrayAnnotation(type.typeAnnotation)

  if (type.type === "TSTypeOperator" && type.operator === "readonly") {
    return isArrayAnnotation(type.typeAnnotation)
  }

  return (
    type.type === "TSTypeReference" &&
    type.typeName.type === "Identifier" &&
    (type.typeName.name === "Array" || type.typeName.name === "ReadonlyArray")
  )
}

const ARRAY_RETURNING_METHODS = new Set([
  "map",
  "filter",
  "flatMap",
  "slice",
  "concat",
  "toSorted",
  "toReversed",
  "toSpliced",
])

/** Recognize local array evidence; unknown receivers and iterator pipelines are deliberately excluded. */
export function isKnownArrayExpression(
  sourceCode: SourceCode,
  node: ESTree.Node,
  visited = new Set<Variable>(),
): boolean {
  node = unwrapExpression(node)

  if (node.type === "ArrayExpression") return true

  if (node.type === "CallExpression") {
    const method = matchArrayMethod(node.callee, ARRAY_RETURNING_METHODS)

    return (
      method !== null &&
      isKnownArrayExpression(sourceCode, method.object, visited)
    )
  }

  if (node.type !== "Identifier") return false
  const variable = resolveArrayBinding(sourceCode, node)

  if (variable === null || visited.has(variable)) return false
  visited.add(variable)

  if (
    variable.references.some(
      (reference) => reference.isWrite() && !reference.init,
    )
  )
    return false

  for (const identifier of variable.identifiers) {
    const annotation = identifier.typeAnnotation?.typeAnnotation

    if (annotation !== undefined) return isArrayAnnotation(annotation)
  }

  for (const definition of variable.defs) {
    if (
      definition.type === "Variable" &&
      definition.node.type === "VariableDeclarator" &&
      definition.node.id.type === "Identifier" &&
      definition.node.init !== null &&
      definition.node.parent.type === "VariableDeclaration" &&
      definition.node.parent.kind === "const"
    ) {
      return isKnownArrayExpression(sourceCode, definition.node.init, visited)
    }
  }

  return false
}
