import type { ESTree } from "@oxlint/plugins"
import {
  resolveType,
  type ResolvedTypeVisitor,
  visibleTypeAlias,
} from "./type-alias-resolution.ts"
import {
  isBuiltIn,
  TRANSPARENT_WRAPPERS,
  type TypeEnvironment,
  typeReferenceName,
  unwrapTransparentType,
} from "./type-environment.ts"

export type WideningTargetKind =
  | "anonymous object"
  | "generic container"
  | "object"
  | "open dictionary"
  | "unknown"

export type WideningTarget = { readonly kind: WideningTargetKind }

function broadKeyVisitor(
  environment: TypeEnvironment,
): ResolvedTypeVisitor<boolean> {
  return function visit(type, resolve): boolean {
    const unwrapped = unwrapTransparentType(type)

    if (unwrapped !== type) return resolve(unwrapped, visit)

    if (
      unwrapped.type === "TSStringKeyword" ||
      unwrapped.type === "TSNumberKeyword" ||
      unwrapped.type === "TSSymbolKeyword"
    )
      return true

    if (unwrapped.type === "TSUnionType") {
      return unwrapped.types.some((member) => resolve(member, visit))
    }

    return (
      unwrapped.type === "TSTypeReference" &&
      typeReferenceName(unwrapped) === "PropertyKey" &&
      isBuiltIn("PropertyKey", unwrapped, environment)
    )
  }
}

const UNKNOWN_TARGET: WideningTarget = { kind: "unknown" }

const OBJECT_TARGET: WideningTarget = { kind: "object" }

const OPEN_DICTIONARY_TARGET: WideningTarget = { kind: "open dictionary" }

const ANONYMOUS_OBJECT_TARGET: WideningTarget = { kind: "anonymous object" }

const GENERIC_CONTAINER_TARGET: WideningTarget = { kind: "generic container" }

function broadTargetVisitor(
  environment: TypeEnvironment,
): ResolvedTypeVisitor<WideningTarget | null> {
  const classifyKey = broadKeyVisitor(environment)

  return function visit(type, resolve): WideningTarget | null {
    const unwrapped = unwrapTransparentType(type)

    if (unwrapped !== type) return resolve(unwrapped, visit)

    if (unwrapped.type === "TSUnknownKeyword") return UNKNOWN_TARGET

    if (unwrapped.type === "TSObjectKeyword") return OBJECT_TARGET

    if (unwrapped.type === "TSTypeLiteral") {
      return unwrapped.members.some(
        (member) => member.type === "TSIndexSignature",
      )
        ? OPEN_DICTIONARY_TARGET
        : null
    }

    if (unwrapped.type === "TSMappedType") {
      return resolve(unwrapped.constraint, classifyKey)
        ? OPEN_DICTIONARY_TARGET
        : null
    }

    if (unwrapped.type !== "TSTypeReference") return null
    const name = typeReferenceName(unwrapped)

    if (name === null || !isBuiltIn(name, unwrapped, environment)) return null

    if (TRANSPARENT_WRAPPERS.has(name)) {
      const wrapped = unwrapped.typeArguments?.params[0]

      return wrapped === undefined ? null : resolve(wrapped, visit)
    }

    if (name === "Record") {
      const key = unwrapped.typeArguments?.params[0]

      return key === undefined || resolve(key, classifyKey)
        ? OPEN_DICTIONARY_TARGET
        : null
    }

    return null
  }
}

export function classifyWideningTarget(
  type: ESTree.TSType,
  getEnvironment: () => TypeEnvironment,
  fileMayHaveTypeAlias = true,
): WideningTarget | null {
  const unwrapped = unwrapTransparentType(type)

  if (unwrapped.type === "TSUnknownKeyword") return UNKNOWN_TARGET

  if (unwrapped.type === "TSObjectKeyword") return OBJECT_TARGET

  if (unwrapped.type === "TSTypeLiteral") {
    return unwrapped.members.some(
      (member) => member.type === "TSIndexSignature",
    )
      ? OPEN_DICTIONARY_TARGET
      : unwrapped.members.length > 0
        ? ANONYMOUS_OBJECT_TARGET
        : null
  }

  if (unwrapped.type === "TSMappedType") return OPEN_DICTIONARY_TARGET

  if (unwrapped.type !== "TSTypeReference") return null

  const name = typeReferenceName(unwrapped)

  if (name === null) return null

  const isTransparentWrapper = TRANSPARENT_WRAPPERS.has(name)

  if (!fileMayHaveTypeAlias) {
    if (isTransparentWrapper) {
      const wrapped = unwrapped.typeArguments?.params[0]

      if (wrapped === undefined) return null
      const inner = classifyWideningTarget(wrapped, getEnvironment, false)

      return inner !== null && isBuiltIn(name, unwrapped, getEnvironment())
        ? inner
        : null
    }

    if (name !== "Record") return null
  }

  const environment = getEnvironment()

  if (isTransparentWrapper && isBuiltIn(name, unwrapped, environment)) {
    const wrapped = unwrapped.typeArguments?.params[0]

    return wrapped === undefined
      ? null
      : classifyWideningTarget(wrapped, getEnvironment, fileMayHaveTypeAlias)
  }

  if (name !== "Record" && !environment.typeAliases.aliasNames.has(name)) {
    return null
  }

  const alias = visibleTypeAlias(name, unwrapped, environment.typeAliases)

  const resolved = resolveType(
    unwrapped,
    environment.typeAliases,
    broadTargetVisitor(environment),
  )

  if ((alias?.typeParameters?.params.length ?? 0) > 0) {
    return resolved?.kind === "open dictionary"
      ? GENERIC_CONTAINER_TARGET
      : null
  }

  return resolved
}
