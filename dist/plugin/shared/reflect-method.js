import { resolveVariable } from "./scope.js";
function isGlobalReflect(sourceCode, expression) {
    if (expression.type !== "Identifier" || expression.name !== "Reflect")
        return false;
    if (sourceCode.isGlobalReference(expression))
        return true;
    const variable = resolveVariable(sourceCode, expression);
    return variable === null || variable.defs.length === 0;
}
/** Reports whether a call target names one method on the global Reflect object. */
export function isGlobalReflectMethodCall(sourceCode, callee, methodName) {
    if (callee.type !== "MemberExpression")
        return false;
    const property = callee.property;
    const matchesMethod = callee.computed
        ? property.type === "Literal" && property.value === methodName
        : property.type === "Identifier" && property.name === methodName;
    return matchesMethod && isGlobalReflect(sourceCode, callee.object);
}
