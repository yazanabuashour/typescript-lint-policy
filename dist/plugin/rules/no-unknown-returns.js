import { defineRule } from "@oxlint/plugins";
import { createTypeAliasEnvironment, hasVisibleTypeBinding, resolvedTypeMatches, } from "../shared/type-alias-resolution.js";
import { mayHaveTypeAliasDeclaration } from "../shared/type-bindings.js";
function resolvesToUnknownReturn(type, getEnvironment, fileMayHaveTypeAlias) {
    if (type.type === "TSUnknownKeyword")
        return true;
    if (type.type === "TSParenthesizedType") {
        return resolvesToUnknownReturn(type.typeAnnotation, getEnvironment, fileMayHaveTypeAlias);
    }
    if (type.type === "TSUnionType") {
        return type.types.some((member) => resolvesToUnknownReturn(member, getEnvironment, fileMayHaveTypeAlias));
    }
    if (type.type !== "TSTypeReference" || type.typeName.type !== "Identifier")
        return false;
    const name = type.typeName.name;
    const isPromise = name === "Promise" || name === "PromiseLike";
    if (!fileMayHaveTypeAlias) {
        if (!isPromise)
            return false;
        const value = type.typeArguments?.params[0];
        if (value === undefined ||
            !resolvesToUnknownReturn(value, getEnvironment, false)) {
            return false;
        }
        return !hasVisibleTypeBinding(name, type, getEnvironment());
    }
    const currentEnvironment = getEnvironment();
    if (!isPromise && !currentEnvironment.aliasNames.has(name)) {
        return false;
    }
    return resolvedTypeMatches(type, currentEnvironment, (resolved, matches) => {
        if (resolved.type === "TSUnknownKeyword")
            return true;
        if (resolved.type === "TSParenthesizedType") {
            return matches(resolved.typeAnnotation);
        }
        if (resolved.type === "TSUnionType")
            return resolved.types.some(matches);
        if (resolved.type !== "TSTypeReference" ||
            resolved.typeName.type !== "Identifier" ||
            (resolved.typeName.name !== "Promise" &&
                resolved.typeName.name !== "PromiseLike") ||
            hasVisibleTypeBinding(resolved.typeName.name, resolved, currentEnvironment)) {
            return false;
        }
        const value = resolved.typeArguments?.params[0];
        return value !== undefined && matches(value);
    });
}
/** Ban function contracts that return unknown instead of a parsed domain type. */
export const noUnknownReturnsRule = defineRule({
    meta: {
        type: "problem",
        docs: {
            description: "Disallow functions whose explicit return contract is unknown or Promise<unknown>.",
        },
        messages: {
            unknownReturn: "This function exposes `unknown` to its caller. Parse the value at its boundary and return a named domain type.",
        },
    },
    createOnce(context) {
        let environment = null;
        let fileMayHaveTypeAlias = false;
        const getEnvironment = () => {
            environment ??= createTypeAliasEnvironment(context.sourceCode.ast, context.sourceCode.visitorKeys, context.sourceCode.text);
            return environment;
        };
        const checkReturnType = (node) => {
            const annotation = node.returnType;
            if (annotation === null || annotation === undefined)
                return;
            if (!resolvesToUnknownReturn(annotation.typeAnnotation, getEnvironment, fileMayHaveTypeAlias))
                return;
            context.report({
                node: annotation.typeAnnotation,
                messageId: "unknownReturn",
            });
        };
        return {
            before() {
                environment = null;
                const text = context.sourceCode.text;
                if (!text.includes("unknown"))
                    return false;
                fileMayHaveTypeAlias = mayHaveTypeAliasDeclaration(text);
                return true;
            },
            after() {
                environment = null;
            },
            ArrowFunctionExpression: checkReturnType,
            FunctionDeclaration: checkReturnType,
            FunctionExpression: checkReturnType,
            TSCallSignatureDeclaration: checkReturnType,
            TSConstructSignatureDeclaration: checkReturnType,
            TSConstructorType: checkReturnType,
            TSDeclareFunction: checkReturnType,
            TSEmptyBodyFunctionExpression: checkReturnType,
            TSFunctionType: checkReturnType,
            TSMethodSignature: checkReturnType,
        };
    },
});
