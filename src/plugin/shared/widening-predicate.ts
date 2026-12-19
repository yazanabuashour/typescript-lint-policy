import type { ESTree, SourceCode } from "@oxlint/plugins"
import {
  containsUnknownType,
  functionParameterBindingName,
  functionParameterTypeAnnotation,
} from "./function-parameters.ts"
import {
  type FunctionSignature,
  hasKnownCallArgumentEvidence,
  isFunctionExpression,
  localFunctionForCall,
  unwrapExpression,
} from "./known-evidence.ts"
import type { TypeEnvironment } from "./type-environment.ts"

function typePredicateSubjectIndex(
  sourceCode: SourceCode,
  owner: FunctionSignature,
): number | null {
  const predicate = owner.returnType?.typeAnnotation

  if (
    predicate?.type !== "TSTypePredicate" ||
    predicate.parameterName.type !== "Identifier"
  ) {
    return null
  }

  const predicateParameterName = predicate.parameterName.name

  const index = owner.params.findIndex(
    (parameter) =>
      functionParameterBindingName(parameter, sourceCode) ===
      predicateParameterName,
  )

  return index === -1 ? null : index
}

function isFunctionSignature(node: ESTree.Node): node is FunctionSignature {
  return isFunctionExpression(node) || node.type === "TSFunctionType"
}

export function sourceKeyName(
  sourceCode: SourceCode,
  key: ESTree.PropertyKey,
): string {
  if (key.type === "Identifier" || key.type === "PrivateIdentifier")
    return key.name

  if (key.type === "Literal") return String(key.value)

  return sourceCode.getText(key)
}

export function functionOwnerName(
  sourceCode: SourceCode,
  owner: FunctionSignature | null,
): string {
  if (owner === null) return "anonymous function"

  if (owner.type === "TSFunctionType") {
    const binding = owner.parent.parent

    return binding?.type === "Identifier" ? binding.name : "anonymous function"
  }

  if (owner.id !== null) return owner.id.name
  const parent = owner.parent

  if (parent.type === "VariableDeclarator" && parent.id.type === "Identifier")
    return parent.id.name

  if (parent.type === "MethodDefinition")
    return sourceKeyName(sourceCode, parent.key)

  return "anonymous function"
}

export function isLocalCallableExpression(
  callee: ESTree.CallExpression["callee"],
): boolean {
  if (callee.type === "Super" || callee.type === "V8IntrinsicExpression")
    return false
  const unwrapped = unwrapExpression(callee)

  return unwrapped.type === "Identifier" || isFunctionExpression(unwrapped)
}

/** Record a type predicate whose subject accepts `unknown`; returns true if invoked directly as an inline IIFE. */
export function registerUnknownTypePredicate(
  predicate: ESTree.TSTypePredicate,
  sourceCode: SourceCode,
  predicateNames: Set<string>,
): boolean {
  const annotation = predicate.parent

  if (annotation.type !== "TSTypeAnnotation") return false
  const owner = annotation.parent

  if (!isFunctionSignature(owner)) return false
  const index = typePredicateSubjectIndex(sourceCode, owner)

  if (index === null) return false
  const parameter = owner.params[index]

  const paramAnnotation =
    parameter === undefined ? null : functionParameterTypeAnnotation(parameter)

  if (
    !paramAnnotation ||
    !containsUnknownType(paramAnnotation.typeAnnotation)
  ) {
    return false
  }

  if (owner.type === "TSFunctionType") {
    const binding = owner.parent.parent

    if (binding?.type === "Identifier") {
      predicateNames.add(binding.name)
    }

    return false
  }

  if (owner.id !== null) {
    predicateNames.add(owner.id.name)
  }

  let child: ESTree.Node = owner
  let holder: ESTree.Node | null = owner.parent

  while (
    holder !== null &&
    (holder.type === "ParenthesizedExpression" ||
      holder.type === "TSAsExpression" ||
      holder.type === "TSSatisfiesExpression" ||
      holder.type === "TSTypeAssertion" ||
      holder.type === "TSNonNullExpression")
  ) {
    child = holder
    holder = holder.parent
  }

  if (
    holder?.type === "VariableDeclarator" &&
    holder.id.type === "Identifier"
  ) {
    predicateNames.add(holder.id.name)
  }

  return holder?.type === "CallExpression" && holder.callee === child
}

/** Filter candidate calls down to those whose callee can target an unknown-accepting type predicate. */
export function isCandidatePredicateCall(
  node: ESTree.CallExpression,
  predicateNames: ReadonlySet<string>,
  hasInlinePredicate: boolean,
): boolean {
  if (
    node.callee.type === "Super" ||
    node.callee.type === "V8IntrinsicExpression"
  ) {
    return false
  }

  const callee = unwrapExpression(node.callee)

  return callee.type === "Identifier"
    ? predicateNames.has(callee.name)
    : hasInlinePredicate && isFunctionExpression(callee)
}

/** Calls are intentionally limited to explicit, same-file predicate signatures. */
export function knownPredicateArgument(
  sourceCode: SourceCode,
  node: ESTree.CallExpression,
  environment: TypeEnvironment,
) {
  if (
    node.callee.type === "Super" ||
    node.callee.type === "V8IntrinsicExpression"
  )
    return null
  const owner = localFunctionForCall(sourceCode, node.callee)

  if (owner === null) return null
  const index = typePredicateSubjectIndex(sourceCode, owner)

  if (index === null) return null
  const parameter = owner.params[index]
  const argument = node.arguments[index]

  if (
    parameter === undefined ||
    argument === undefined ||
    argument.type === "SpreadElement"
  )
    return null
  const annotation = functionParameterTypeAnnotation(parameter)

  if (!annotation || !containsUnknownType(annotation.typeAnnotation))
    return null

  if (!hasKnownCallArgumentEvidence(sourceCode, argument, environment))
    return null

  return {
    owner,
    argument,
    parameter: functionParameterBindingName(parameter, sourceCode),
  }
}
