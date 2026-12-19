import { lexicalTypeParameterBinding } from "./lexical-type-parameters.js";
import { collectTypeBindings } from "./type-bindings.js";
const EMPTY_BINDINGS = [];
const EMPTY_SUBSTITUTIONS = new Map();
const EMPTY_RESOLVING_ALIASES = new Set();
const environmentsByProgram = new WeakMap();
/** Collect every lexical type alias and competing type binding in a program. */
export function createTypeAliasEnvironment(program, visitorKeys, sourceText) {
    const cached = environmentsByProgram.get(program);
    if (cached !== undefined)
        return cached;
    const bindingsByName = new Map();
    const aliasNames = new Set();
    collectTypeBindings(program, visitorKeys, bindingsByName, aliasNames, sourceText);
    const environment = { aliasNames, bindingsByName, visitorKeys };
    environmentsByProgram.set(program, environment);
    return environment;
}
function ancestorDistance(ancestor, node) {
    let current = node;
    let distance = 0;
    while (current !== null) {
        if (current === ancestor)
            return distance;
        current = current.parent;
        distance += 1;
    }
    return null;
}
function nearestTypeBindings(name, use, environment) {
    const named = environment.bindingsByName.get(name);
    const parameter = lexicalTypeParameterBinding(name, use, environment.visitorKeys);
    if (named === undefined) {
        return parameter === null ? EMPTY_BINDINGS : [parameter];
    }
    let nearestDistance = Number.POSITIVE_INFINITY;
    let nearest = [];
    const consider = (candidate) => {
        const distance = ancestorDistance(candidate.scope, use);
        if (distance === null || distance > nearestDistance)
            return;
        if (distance === nearestDistance) {
            nearest.push(candidate);
            return;
        }
        nearestDistance = distance;
        nearest = [candidate];
    };
    for (let index = 0; index < named.length; index += 1) {
        const candidate = named[index];
        if (candidate !== undefined)
            consider(candidate);
    }
    if (parameter !== null)
        consider(parameter);
    return nearest;
}
/** Resolve a unique visible type declaration, respecting lexical shadowing. */
export function visibleTypeDeclaration(name, use, environment) {
    const bindings = nearestTypeBindings(name, use, environment);
    return bindings.length === 1 ? (bindings[0]?.declaration ?? null) : null;
}
/** Resolve the nearest visible alias with this name, respecting lexical shadowing. */
export function visibleTypeAlias(name, use, environment) {
    if (!environment.aliasNames.has(name))
        return null;
    const declaration = visibleTypeDeclaration(name, use, environment);
    return declaration?.type === "TSTypeAliasDeclaration" ? declaration : null;
}
/** Return whether a local declaration shadows a built-in type at this use. */
export function hasVisibleTypeBinding(name, use, environment) {
    return nearestTypeBindings(name, use, environment).length > 0;
}
function typeReferenceName(type) {
    return type.typeName.type === "Identifier" ? type.typeName.name : null;
}
function aliasSubstitutions(alias, reference, base, resolvingAliases) {
    const parameters = alias.typeParameters?.params ?? [];
    if (parameters.length === 0)
        return base;
    const arguments_ = reference.typeArguments?.params ?? [];
    const next = new Map(base);
    for (const [index, parameter] of parameters.entries()) {
        const explicitArgument = arguments_[index];
        const argument = explicitArgument ?? parameter.default;
        if (argument === null || argument === undefined)
            return null;
        // Explicit arguments belong to the caller; defaults belong to this alias.
        const argumentSubstitutions = explicitArgument === undefined ? next : base;
        next.set(parameter, {
            type: argument,
            substitutions: new Map(argumentSubstitutions),
            resolvingAliases: explicitArgument === undefined
                ? new Set([...resolvingAliases, alias])
                : resolvingAliases,
        });
    }
    return next;
}
/** Resolve aliases and preserve lexical substitutions when a visitor evaluates child types. */
export function resolveType(type, environment, visitor) {
    const evaluate = (current, substitutions, resolvingAliases, visit) => {
        if (current.type === "TSTypeReference") {
            const name = typeReferenceName(current);
            if (name !== null &&
                (substitutions.size > 0 || environment.aliasNames.has(name))) {
                const declaration = visibleTypeDeclaration(name, current, environment);
                const substitution = declaration == null ? undefined : substitutions.get(declaration);
                if (substitution !== undefined &&
                    !current.typeArguments?.params.length) {
                    // Resume the argument's caller context, not the alias body's cycle guard.
                    return evaluate(substitution.type, substitution.substitutions, substitution.resolvingAliases, visit);
                }
                const alias = declaration?.type === "TSTypeAliasDeclaration" ? declaration : null;
                if (alias !== null && !resolvingAliases.has(alias)) {
                    const nextSubstitutions = aliasSubstitutions(alias, current, substitutions, resolvingAliases);
                    if (nextSubstitutions !== null) {
                        const nextResolving = new Set(resolvingAliases);
                        nextResolving.add(alias);
                        return evaluate(alias.typeAnnotation, nextSubstitutions, nextResolving, visit);
                    }
                }
            }
        }
        return visit(current, (child, childVisitor) => evaluate(child, substitutions, resolvingAliases, childVisitor));
    };
    return evaluate(type, EMPTY_SUBSTITUTIONS, EMPTY_RESOLVING_ALIASES, visitor);
}
/** Match a resolved type with the same predicate throughout its children. */
export function resolvedTypeMatches(type, environment, matcher) {
    const visit = (current, resolve) => matcher(current, (child) => resolve(child, visit));
    return resolveType(type, environment, visit);
}
/** Return whether a type (directly, in a union, or via a local alias) resolves to a target keyword type. */
export function resolvesToKeywordType(type, keyword, getEnvironment, fileMayHaveTypeAlias = true) {
    if (type.type === keyword)
        return true;
    if (type.type === "TSParenthesizedType") {
        return resolvesToKeywordType(type.typeAnnotation, keyword, getEnvironment, fileMayHaveTypeAlias);
    }
    if (type.type === "TSUnionType") {
        return type.types.some((member) => resolvesToKeywordType(member, keyword, getEnvironment, fileMayHaveTypeAlias));
    }
    if (!fileMayHaveTypeAlias ||
        type.type !== "TSTypeReference" ||
        type.typeName.type !== "Identifier") {
        return false;
    }
    const environment = getEnvironment();
    if (!environment.aliasNames.has(type.typeName.name))
        return false;
    return resolvedTypeMatches(type, environment, (resolved, matches) => {
        if (resolved.type === keyword)
            return true;
        if (resolved.type === "TSParenthesizedType")
            return matches(resolved.typeAnnotation);
        return resolved.type === "TSUnionType" && resolved.types.some(matches);
    });
}
