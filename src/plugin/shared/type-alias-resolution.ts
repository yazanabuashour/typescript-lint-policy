import type { ESTree } from "@oxlint/plugins"
import type { VisitorKeys } from "./ast.ts"
import { lexicalTypeParameterBinding } from "./lexical-type-parameters.ts"
import { collectTypeBindings, type TypeBinding } from "./type-bindings.ts"

type Substitution = {
  readonly substitutions: Substitutions
  readonly resolvingAliases: ReadonlySet<ESTree.TSTypeAliasDeclaration>
  readonly type: ESTree.TSType
}

type Substitutions = ReadonlyMap<ESTree.Node, Substitution>

export type TypeAliasEnvironment = {
  readonly aliasNames: ReadonlySet<string>
  readonly bindingsByName: ReadonlyMap<string, readonly TypeBinding[]>
  readonly visitorKeys: VisitorKeys
}

export type ResolvedTypeMatcher = (
  type: ESTree.TSType,
  matches: (child: ESTree.TSType) => boolean,
) => boolean

export type TypeResolver = <Result>(
  type: ESTree.TSType,
  visitor: ResolvedTypeVisitor<Result>,
) => Result

export type ResolvedTypeVisitor<Result> = (
  type: ESTree.TSType,
  resolve: TypeResolver,
) => Result

const EMPTY_BINDINGS: readonly TypeBinding[] = []

const EMPTY_SUBSTITUTIONS: Substitutions = new Map()

const EMPTY_RESOLVING_ALIASES: ReadonlySet<ESTree.TSTypeAliasDeclaration> =
  new Set()

const environmentsByProgram = new WeakMap<
  ESTree.Program,
  TypeAliasEnvironment
>()

/** Collect every lexical type alias and competing type binding in a program. */
export function createTypeAliasEnvironment(
  program: ESTree.Program,
  visitorKeys: VisitorKeys,
  sourceText?: string,
): TypeAliasEnvironment {
  const cached = environmentsByProgram.get(program)

  if (cached !== undefined) return cached
  const bindingsByName = new Map<string, TypeBinding[]>()
  const aliasNames = new Set<string>()
  collectTypeBindings(
    program,
    visitorKeys,
    bindingsByName,
    aliasNames,
    sourceText,
  )
  const environment = { aliasNames, bindingsByName, visitorKeys }
  environmentsByProgram.set(program, environment)

  return environment
}

function ancestorDistance(
  ancestor: ESTree.Node,
  node: ESTree.Node,
): number | null {
  let current: ESTree.Node | null = node
  let distance = 0

  while (current !== null) {
    if (current === ancestor) return distance
    current = current.parent
    distance += 1
  }

  return null
}

function nearestTypeBindings(
  name: string,
  use: ESTree.Node,
  environment: TypeAliasEnvironment,
): readonly TypeBinding[] {
  const named = environment.bindingsByName.get(name)

  const parameter = lexicalTypeParameterBinding(
    name,
    use,
    environment.visitorKeys,
  )

  if (named === undefined) {
    return parameter === null ? EMPTY_BINDINGS : [parameter]
  }

  let nearestDistance = Number.POSITIVE_INFINITY
  let nearest: TypeBinding[] = []

  const consider = (candidate: TypeBinding): void => {
    const distance = ancestorDistance(candidate.scope, use)

    if (distance === null || distance > nearestDistance) return

    if (distance === nearestDistance) {
      nearest.push(candidate)

      return
    }

    nearestDistance = distance
    nearest = [candidate]
  }

  for (let index = 0; index < named.length; index += 1) {
    const candidate = named[index]

    if (candidate !== undefined) consider(candidate)
  }

  if (parameter !== null) consider(parameter)

  return nearest
}

/** Resolve a unique visible type declaration, respecting lexical shadowing. */
export function visibleTypeDeclaration(
  name: string,
  use: ESTree.Node,
  environment: TypeAliasEnvironment,
): ESTree.Node | null {
  const bindings = nearestTypeBindings(name, use, environment)

  return bindings.length === 1 ? (bindings[0]?.declaration ?? null) : null
}

/** Resolve the nearest visible alias with this name, respecting lexical shadowing. */
export function visibleTypeAlias(
  name: string,
  use: ESTree.Node,
  environment: TypeAliasEnvironment,
): ESTree.TSTypeAliasDeclaration | null {
  if (!environment.aliasNames.has(name)) return null
  const declaration = visibleTypeDeclaration(name, use, environment)

  return declaration?.type === "TSTypeAliasDeclaration" ? declaration : null
}

/** Return whether a local declaration shadows a built-in type at this use. */
export function hasVisibleTypeBinding(
  name: string,
  use: ESTree.Node,
  environment: TypeAliasEnvironment,
): boolean {
  return nearestTypeBindings(name, use, environment).length > 0
}

function typeReferenceName(type: ESTree.TSTypeReference): string | null {
  return type.typeName.type === "Identifier" ? type.typeName.name : null
}

function aliasSubstitutions(
  alias: ESTree.TSTypeAliasDeclaration,
  reference: ESTree.TSTypeReference,
  base: Substitutions,
  resolvingAliases: ReadonlySet<ESTree.TSTypeAliasDeclaration>,
): Substitutions | null {
  const parameters = alias.typeParameters?.params ?? []

  if (parameters.length === 0) return base

  const arguments_ = reference.typeArguments?.params ?? []
  const next = new Map(base)

  for (const [index, parameter] of parameters.entries()) {
    const explicitArgument = arguments_[index]
    const argument = explicitArgument ?? parameter.default

    if (argument === null || argument === undefined) return null
    // Explicit arguments belong to the caller; defaults belong to this alias.
    const argumentSubstitutions = explicitArgument === undefined ? next : base
    next.set(parameter, {
      type: argument,
      substitutions: new Map(argumentSubstitutions),
      resolvingAliases:
        explicitArgument === undefined
          ? new Set([...resolvingAliases, alias])
          : resolvingAliases,
    })
  }

  return next
}

/** Resolve aliases and preserve lexical substitutions when a visitor evaluates child types. */
export function resolveType<Result>(
  type: ESTree.TSType,
  environment: TypeAliasEnvironment,
  visitor: ResolvedTypeVisitor<Result>,
): Result {
  const evaluate = <Value>(
    current: ESTree.TSType,
    substitutions: Substitutions,
    resolvingAliases: ReadonlySet<ESTree.TSTypeAliasDeclaration>,
    visit: ResolvedTypeVisitor<Value>,
  ): Value => {
    if (current.type === "TSTypeReference") {
      const name = typeReferenceName(current)

      if (
        name !== null &&
        (substitutions.size > 0 || environment.aliasNames.has(name))
      ) {
        const declaration = visibleTypeDeclaration(name, current, environment)

        const substitution =
          declaration == null ? undefined : substitutions.get(declaration)

        if (
          substitution !== undefined &&
          !current.typeArguments?.params.length
        ) {
          // Resume the argument's caller context, not the alias body's cycle guard.
          return evaluate(
            substitution.type,
            substitution.substitutions,
            substitution.resolvingAliases,
            visit,
          )
        }

        const alias =
          declaration?.type === "TSTypeAliasDeclaration" ? declaration : null

        if (alias !== null && !resolvingAliases.has(alias)) {
          const nextSubstitutions = aliasSubstitutions(
            alias,
            current,
            substitutions,
            resolvingAliases,
          )

          if (nextSubstitutions !== null) {
            const nextResolving = new Set(resolvingAliases)
            nextResolving.add(alias)

            return evaluate(
              alias.typeAnnotation,
              nextSubstitutions,
              nextResolving,
              visit,
            )
          }
        }
      }
    }

    return visit(current, (child, childVisitor) =>
      evaluate(child, substitutions, resolvingAliases, childVisitor),
    )
  }

  return evaluate(type, EMPTY_SUBSTITUTIONS, EMPTY_RESOLVING_ALIASES, visitor)
}

/** Match a resolved type with the same predicate throughout its children. */
export function resolvedTypeMatches(
  type: ESTree.TSType,
  environment: TypeAliasEnvironment,
  matcher: ResolvedTypeMatcher,
): boolean {
  const visit: ResolvedTypeVisitor<boolean> = (current, resolve) =>
    matcher(current, (child) => resolve(child, visit))

  return resolveType(type, environment, visit)
}

/** Return whether a type (directly, in a union, or via a local alias) resolves to a target keyword type. */
export function resolvesToKeywordType(
  type: ESTree.TSType,
  keyword: "TSObjectKeyword" | "TSUnknownKeyword",
  getEnvironment: () => TypeAliasEnvironment,
  fileMayHaveTypeAlias = true,
): boolean {
  if (type.type === keyword) return true

  if (type.type === "TSParenthesizedType") {
    return resolvesToKeywordType(
      type.typeAnnotation,
      keyword,
      getEnvironment,
      fileMayHaveTypeAlias,
    )
  }

  if (type.type === "TSUnionType") {
    return type.types.some((member) =>
      resolvesToKeywordType(
        member,
        keyword,
        getEnvironment,
        fileMayHaveTypeAlias,
      ),
    )
  }

  if (
    !fileMayHaveTypeAlias ||
    type.type !== "TSTypeReference" ||
    type.typeName.type !== "Identifier"
  ) {
    return false
  }

  const environment = getEnvironment()

  if (!environment.aliasNames.has(type.typeName.name)) return false

  return resolvedTypeMatches(type, environment, (resolved, matches) => {
    if (resolved.type === keyword) return true

    if (resolved.type === "TSParenthesizedType")
      return matches(resolved.typeAnnotation)

    return resolved.type === "TSUnionType" && resolved.types.some(matches)
  })
}
