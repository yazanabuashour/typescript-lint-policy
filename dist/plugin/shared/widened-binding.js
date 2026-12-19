import { resolveVariable } from "./scope.js";
import { assertedExpression, assertionFromExpression, broadTypeKind, unwrapExpressionParentheses, } from "./widening-assertion-types.js";
const functionBoundaryTypes = new Set([
    "ArrowFunctionExpression",
    "FunctionDeclaration",
    "FunctionExpression",
    "TSDeclareFunction",
    "TSEmptyBodyFunctionExpression",
]);
export function functionBoundary(node) {
    let current = node.parent;
    while (current !== null && current.type !== "Program") {
        if (functionBoundaryTypes.has(current.type))
            return current;
        current = current.parent;
    }
    return null;
}
function declarationHasWidenedConst(declaration, name, beforeOffset) {
    if (declaration.kind !== "const")
        return false;
    for (const declarator of declaration.declarations) {
        if (declarator.id.type === "Identifier" &&
            declarator.id.name === name &&
            declarator.init !== null &&
            declarator.end < beforeOffset &&
            (declarator.id.typeAnnotation != null ||
                assertionFromExpression(declarator.init) !== null)) {
            return true;
        }
    }
    return false;
}
function statementListHasWidenedConst(statements, name, beforeOffset) {
    for (const statement of statements) {
        if (statement.start >= beforeOffset)
            break;
        if (statement.type === "VariableDeclaration" &&
            declarationHasWidenedConst(statement, name, beforeOffset)) {
            return true;
        }
        if (statement.type === "ExportNamedDeclaration" &&
            statement.declaration?.type === "VariableDeclaration" &&
            declarationHasWidenedConst(statement.declaration, name, beforeOffset)) {
            return true;
        }
    }
    return false;
}
/** Fast AST check proving whether any lexical const in the same function boundary could widen `name`. */
export function mayHaveWidenedConstBinding(node, name, boundary) {
    let current = node.parent;
    while (current !== null) {
        if (current.type === "BlockStatement" ||
            current.type === "Program" ||
            current.type === "StaticBlock" ||
            current.type === "TSModuleBlock") {
            if (statementListHasWidenedConst(current.body, name, node.start)) {
                return true;
            }
        }
        else if (current.type === "SwitchStatement") {
            for (const switchCase of current.cases) {
                if (statementListHasWidenedConst(switchCase.consequent, name, node.start)) {
                    return true;
                }
            }
        }
        else if (current.type === "ForStatement" &&
            current.init?.type === "VariableDeclaration" &&
            declarationHasWidenedConst(current.init, name, node.start)) {
            return true;
        }
        if (current === boundary)
            break;
        current = current.parent;
    }
    return false;
}
function variableDeclarator(variable) {
    for (const definition of variable.defs) {
        if (definition.type === "Variable" &&
            definition.node.type === "VariableDeclarator") {
            return definition.node;
        }
    }
    return null;
}
function knownValueEvidence(expression, sourceCode, boundary, visitedVariables, environment) {
    const unwrapped = unwrapExpressionParentheses(expression);
    if (unwrapped.type === "TSAsExpression" ||
        unwrapped.type === "TSTypeAssertion") {
        if (broadTypeKind(unwrapped.typeAnnotation, environment) !== null)
            return null;
        return { type: unwrapped.typeAnnotation };
    }
    if (unwrapped.type === "Literal" || unwrapped.type === "TemplateLiteral") {
        return { type: null };
    }
    if (unwrapped.type === "ArrayExpression" ||
        unwrapped.type === "ArrowFunctionExpression" ||
        unwrapped.type === "ClassExpression" ||
        unwrapped.type === "FunctionExpression" ||
        unwrapped.type === "NewExpression" ||
        unwrapped.type === "ObjectExpression") {
        return { type: null };
    }
    if (unwrapped.type !== "Identifier")
        return null;
    const variable = resolveVariable(sourceCode, unwrapped);
    if (variable === null || visitedVariables.has(variable))
        return null;
    const annotatedIdentifier = variable.identifiers.find((identifier) => identifier.typeAnnotation !== null &&
        identifier.typeAnnotation !== undefined);
    const annotation = annotatedIdentifier?.typeAnnotation?.typeAnnotation;
    if (annotation !== undefined && annotatedIdentifier !== undefined) {
        if (functionBoundary(annotatedIdentifier) !== boundary ||
            broadTypeKind(annotation, environment) !== null) {
            return null;
        }
        return { type: annotation };
    }
    const declarator = variableDeclarator(variable);
    if (declarator === null ||
        declarator.parent.type !== "VariableDeclaration" ||
        declarator.parent.kind !== "const" ||
        declarator.init === null ||
        variable.references.some((reference) => reference.isWrite() && !reference.init) ||
        functionBoundary(declarator) !== boundary) {
        return null;
    }
    visitedVariables.add(variable);
    return knownValueEvidence(declarator.init, sourceCode, boundary, visitedVariables, environment);
}
export function widenedBinding(variable, sourceCode, getEnvironment) {
    const declarator = variableDeclarator(variable);
    if (declarator === null ||
        declarator.parent.type !== "VariableDeclaration" ||
        declarator.parent.kind !== "const" ||
        declarator.id.type !== "Identifier" ||
        declarator.init === null ||
        variable.references.some((reference) => reference.isWrite() && !reference.init)) {
        return null;
    }
    const declaredType = declarator.id.typeAnnotation?.typeAnnotation;
    const initializerAssertion = assertionFromExpression(declarator.init);
    if (declaredType === undefined && initializerAssertion === null)
        return null;
    const environment = getEnvironment();
    const initializerBroadKind = initializerAssertion === null
        ? null
        : broadTypeKind(initializerAssertion.typeAnnotation, environment);
    const declaredBroadKind = declaredType === undefined ? null : broadTypeKind(declaredType, environment);
    const broadKind = declaredBroadKind ?? initializerBroadKind;
    if (broadKind === null)
        return null;
    const boundary = functionBoundary(declarator);
    const originalExpression = initializerAssertion !== null && initializerBroadKind !== null
        ? assertedExpression(initializerAssertion)
        : declarator.init;
    const evidence = knownValueEvidence(originalExpression, sourceCode, boundary, new Set([variable]), environment);
    return evidence === null
        ? null
        : { broadKind, evidence, declaredAt: declarator.end, boundary };
}
