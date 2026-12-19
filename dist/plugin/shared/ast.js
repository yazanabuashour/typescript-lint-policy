function isNode(value) {
    return (typeof value === "object" &&
        value !== null &&
        "type" in value &&
        typeof value.type === "string");
}
/** Visit every AST child using Oxlint visitor keys without following parent pointers. */
export function forEachChildNode(node, visitorKeys, visit) {
    const keys = visitorKeys[node.type];
    if (keys === undefined || keys.length === 0)
        return;
    for (let index = 0; index < keys.length; index += 1) {
        const key = keys[index];
        if (key === undefined)
            continue;
        const descriptor = Object.getOwnPropertyDescriptor(node, key);
        if (descriptor === undefined)
            continue;
        const value = descriptor.value;
        if (isNode(value)) {
            visit(value);
        }
        else if (Array.isArray(value)) {
            for (let itemIndex = 0; itemIndex < value.length; itemIndex += 1) {
                const child = value[itemIndex];
                if (isNode(child))
                    visit(child);
            }
        }
    }
}
function isExpressionWrapper(node) {
    return (node.type === "ChainExpression" ||
        node.type === "ParenthesizedExpression" ||
        node.type === "TSNonNullExpression" ||
        node.type === "TSAsExpression" ||
        node.type === "TSSatisfiesExpression" ||
        node.type === "TSTypeAssertion");
}
export function unwrapExpression(node) {
    let current = node ?? null;
    while (current !== null && isExpressionWrapper(current)) {
        current = current.expression;
    }
    return current;
}
export function getPropertyName(expression) {
    if (expression === null || expression === undefined)
        return null;
    if (expression.type === "Identifier" ||
        expression.type === "PrivateIdentifier") {
        return expression.name;
    }
    if (expression.type === "Literal" && typeof expression.value === "string") {
        return expression.value;
    }
    return null;
}
/** Resolve public dot properties and string-literal computed properties, not variable keys. */
export function getMemberPropertyName(member) {
    if (member.computed)
        return literalStringValue(unwrapExpression(member.property));
    return member.property.type === "Identifier" ? member.property.name : null;
}
export function isIdentifier(node, name) {
    return (node?.type === "Identifier" && (name === undefined || node.name === name));
}
export function literalStringValue(expression) {
    return expression?.type === "Literal" && typeof expression.value === "string"
        ? expression.value
        : null;
}
const ASCII_ESCAPE = /\\(?:u(?:00[2-7]|\{0*[2-7])|x[2-7]|[1-7]|0[0-7]|[\r\n\u2028\u2029]|[ac-eg-mo-qswyzA-Z89_:])/u;
/** Return whether source text contains an escape or line continuation that can alter an ASCII identifier or string literal. */
export function hasAsciiEscape(text) {
    return text.includes("\\") && ASCII_ESCAPE.test(text);
}
