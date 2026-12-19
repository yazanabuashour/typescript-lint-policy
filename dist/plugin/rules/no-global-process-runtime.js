import { defineRule, } from "@oxlint/plugins";
import { getMemberPropertyName, getPropertyName, hasAsciiEscape, literalStringValue, unwrapExpression, } from "../shared/ast.js";
import { resolveVariable as resolveScopeVariable } from "../shared/scope.js";
const RUNTIME_PROPERTIES = new Set(["platform", "arch"]);
const NODE_OS_MODULES = new Set(["node:os", "os"]);
const RUNTIME_PROPERTY_TEXT = /\b(?:platform|arch)\b/u;
function resolvesToImportSpecifier(sourceCode, identifier, specifier) {
    const variable = resolveVariable(sourceCode, identifier);
    return (variable !== null &&
        variable.defs.some((definition) => definition.node === specifier));
}
function normalizePath(path) {
    return path.replaceAll("\\", "/");
}
function repoPath(filename, cwd) {
    const normalizedFilename = normalizePath(filename);
    const normalizedCwd = normalizePath(cwd).replace(/\/+$/u, "");
    const prefix = `${normalizedCwd}/`;
    return normalizedFilename.startsWith(prefix)
        ? normalizedFilename.slice(prefix.length)
        : normalizedFilename;
}
function allowedFiles(options) {
    const [option] = options ?? [];
    if (option === undefined || option === null)
        return [];
    // SAFETY: Oxlint validates this value against the rule schema before create runs.
    const config = option;
    return config.allowFiles ?? [];
}
function isAllowedFile(filename, cwd, allowed) {
    const path = repoPath(filename, cwd);
    return allowed.some((suffix) => path === suffix || path.endsWith(`/${suffix}`));
}
function resolveVariable(sourceCode, identifier) {
    return identifier.type === "Identifier"
        ? resolveScopeVariable(sourceCode, identifier)
        : null;
}
function isUnshadowedGlobal(sourceCode, node, name) {
    const expression = unwrapExpression(node);
    if (expression?.type !== "Identifier" || expression.name !== name) {
        return false;
    }
    const variable = resolveVariable(sourceCode, expression);
    return variable === null || variable.defs.length === 0;
}
function isGlobalProcessObject(sourceCode, node) {
    const expression = unwrapExpression(node);
    if (isUnshadowedGlobal(sourceCode, expression ?? node, "process"))
        return true;
    if (expression?.type !== "MemberExpression")
        return false;
    return (isUnshadowedGlobal(sourceCode, expression.object, "globalThis") &&
        getMemberPropertyName(expression) === "process");
}
function runtimeMessage(property) {
    return `Inject a project-owned host ${property} contract instead of reading process.${property} directly.`;
}
function mayContainHostRuntime(text) {
    if ((text.includes("platform") || text.includes("arch")) &&
        (text.includes("process") || text.includes("os")) &&
        RUNTIME_PROPERTY_TEXT.test(text)) {
        return true;
    }
    return hasAsciiEscape(text);
}
export const noGlobalProcessRuntimeRule = defineRule({
    meta: {
        type: "problem",
        docs: {
            description: "Disallow direct host platform and architecture reads outside declared adapter files.",
        },
        schema: [
            {
                type: "object",
                properties: {
                    allowFiles: {
                        type: "array",
                        items: { type: "string" },
                        uniqueItems: true,
                    },
                },
                additionalProperties: false,
            },
        ],
    },
    createOnce(context) {
        const nodeOsNamespaces = new Map();
        const nodeOsRuntimeImports = new Map();
        function trackImportDeclaration(node) {
            const source = literalStringValue(node.source);
            if (source === null ||
                !NODE_OS_MODULES.has(source) ||
                node.importKind === "type")
                return;
            for (const specifier of node.specifiers) {
                if (specifier.type === "ImportNamespaceSpecifier" ||
                    specifier.type === "ImportDefaultSpecifier") {
                    nodeOsNamespaces.set(specifier.local.name, specifier);
                    continue;
                }
                if (specifier.importKind === "type")
                    continue;
                const imported = getPropertyName(specifier.imported);
                if (imported !== null && RUNTIME_PROPERTIES.has(imported)) {
                    nodeOsRuntimeImports.set(specifier.local.name, {
                        specifier,
                        property: imported,
                    });
                }
            }
        }
        function nodeOsRuntimeCall(callee) {
            const expression = unwrapExpression(callee);
            if (expression?.type === "Identifier") {
                const tracked = nodeOsRuntimeImports.get(expression.name);
                if (tracked === undefined)
                    return null;
                return resolvesToImportSpecifier(context.sourceCode, expression, tracked.specifier)
                    ? tracked.property
                    : null;
            }
            if (expression?.type !== "MemberExpression" ||
                nodeOsNamespaces.size === 0)
                return null;
            const property = getMemberPropertyName(expression);
            if (property === null || !RUNTIME_PROPERTIES.has(property))
                return null;
            const object = unwrapExpression(expression.object);
            if (object?.type !== "Identifier")
                return null;
            const specifier = nodeOsNamespaces.get(object.name);
            if (specifier === undefined)
                return null;
            return resolvesToImportSpecifier(context.sourceCode, object, specifier)
                ? property
                : null;
        }
        return {
            before() {
                nodeOsNamespaces.clear();
                nodeOsRuntimeImports.clear();
                if (context.options.length > 0) {
                    const allowed = allowedFiles(context.options);
                    if (allowed.length > 0 &&
                        isAllowedFile(context.filename, context.cwd, allowed)) {
                        return false;
                    }
                }
                return mayContainHostRuntime(context.sourceCode.text);
            },
            after() {
                nodeOsNamespaces.clear();
                nodeOsRuntimeImports.clear();
            },
            ImportDeclaration: trackImportDeclaration,
            MemberExpression(node) {
                const property = getMemberPropertyName(node);
                if (property === null || !RUNTIME_PROPERTIES.has(property))
                    return;
                if (!isGlobalProcessObject(context.sourceCode, node.object))
                    return;
                context.report({ node, message: runtimeMessage(property) });
            },
            CallExpression(node) {
                if (nodeOsNamespaces.size === 0 && nodeOsRuntimeImports.size === 0)
                    return;
                const property = nodeOsRuntimeCall(node.callee);
                if (property === null)
                    return;
                context.report({ node, message: runtimeMessage(property) });
            },
        };
    },
});
