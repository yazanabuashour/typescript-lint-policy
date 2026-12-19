import { isFunction, isSingleLine, skipChainExpression, } from "./padding-line-ast.js";
function isTypeList(type) {
    return Array.isArray(type);
}
// Matches a node type whose first token is the given keyword.
function newKeywordTester(type, keyword) {
    if (!isTypeList(type)) {
        return {
            nodeTypes: [type],
            test(node, sourceCode) {
                return (node.type === type && sourceCode.text.startsWith(keyword, node.start));
            },
        };
    }
    const allowedTypes = new Set(type);
    return {
        nodeTypes: type,
        test(node, sourceCode) {
            return (allowedTypes.has(node.type) &&
                sourceCode.text.startsWith(keyword, node.start));
        },
    };
}
function multiline(tester) {
    const test = (node, sourceCode, getHasExoticNewlines) => tester.test(node, sourceCode, getHasExoticNewlines) &&
        !isSingleLine(node, sourceCode.text, getHasExoticNewlines());
    return tester.nodeTypes === undefined
        ? { test }
        : { nodeTypes: tester.nodeTypes, test };
}
function isIIFEStatement(node) {
    if (node.type === "ExpressionStatement") {
        let expression = skipChainExpression(node.expression);
        if (expression.type === "UnaryExpression")
            expression = skipChainExpression(expression.argument);
        if (expression.type === "CallExpression") {
            let callee = expression.callee;
            while (callee.type === "SequenceExpression") {
                const lastExpression = callee.expressions.at(-1);
                if (lastExpression === undefined)
                    throw new Error("Padding rule invariant: sequence expression is empty");
                callee = lastExpression;
            }
            return isFunction(callee);
        }
    }
    return false;
}
function expressionTailBlock(node) {
    let current = node;
    while (true) {
        if (current.type === "FunctionExpression")
            return current.body;
        if (current.type === "ArrowFunctionExpression") {
            if (current.body.type === "BlockStatement")
                return current.body;
            current = current.body;
            continue;
        }
        if (current.type === "AssignmentExpression" ||
            current.type === "BinaryExpression" ||
            current.type === "LogicalExpression") {
            current = current.right;
            continue;
        }
        if (current.type === "ConditionalExpression") {
            current = current.alternate;
            continue;
        }
        if (current.type === "UnaryExpression" ||
            current.type === "AwaitExpression") {
            current = current.argument;
            continue;
        }
        if (current.type === "YieldExpression") {
            if (current.argument === null)
                return null;
            current = current.argument;
            continue;
        }
        if (current.type === "ChainExpression" ||
            current.type === "TSTypeAssertion") {
            current = current.expression;
            continue;
        }
        if (current.type === "NewExpression") {
            if (current.arguments.length > 0)
                return null;
            current = current.callee;
            continue;
        }
        if (current.type === "SequenceExpression") {
            const last = current.expressions.at(-1);
            if (last === undefined)
                return null;
            current = last;
            continue;
        }
        return null;
    }
}
function statementTailBlock(node) {
    let tail = node;
    while (true) {
        if (tail.type === "BlockStatement" || tail.type === "SwitchStatement") {
            return tail;
        }
        if (tail.type === "TryStatement") {
            return tail.finalizer ?? tail.handler?.body ?? tail.block;
        }
        if (tail.type === "FunctionDeclaration") {
            return tail.body;
        }
        if (tail.type === "SwitchCase") {
            let lastStatement = null;
            for (let index = tail.consequent.length - 1; index >= 0; index -= 1) {
                const statement = tail.consequent[index];
                if (statement !== undefined && statement.type !== "EmptyStatement") {
                    lastStatement = statement;
                    break;
                }
            }
            if (lastStatement === null)
                return null;
            tail = lastStatement;
            continue;
        }
        if (tail.type === "IfStatement") {
            tail = tail.alternate ?? tail.consequent;
            continue;
        }
        if (tail.type === "ForStatement" ||
            tail.type === "ForInStatement" ||
            tail.type === "ForOfStatement" ||
            tail.type === "WhileStatement" ||
            tail.type === "WithStatement" ||
            tail.type === "LabeledStatement") {
            tail = tail.body;
            continue;
        }
        if (tail.type === "ExportNamedDeclaration") {
            if (tail.declaration === null)
                return null;
            tail = tail.declaration;
            continue;
        }
        if (tail.type === "ExportDefaultDeclaration") {
            tail = tail.declaration;
            continue;
        }
        if (tail.type === "VariableDeclaration") {
            const lastDeclarator = tail.declarations.at(-1);
            return lastDeclarator?.init != null
                ? expressionTailBlock(lastDeclarator.init)
                : null;
        }
        if (tail.type === "ExpressionStatement") {
            return expressionTailBlock(tail.expression);
        }
        if (tail.type === "ReturnStatement") {
            return tail.argument !== null ? expressionTailBlock(tail.argument) : null;
        }
        if (tail.type === "ThrowStatement") {
            return expressionTailBlock(tail.argument);
        }
        return expressionTailBlock(tail);
    }
}
function hasOnlyTrailingSemicolonsOrComments(text, start, end) {
    if (start === end)
        return true;
    if (end === start + 1 && text.charCodeAt(start) === 59)
        return true;
    for (let index = start; index < end; index += 1) {
        const code = text.charCodeAt(index);
        if (code === 59 ||
            code === 32 ||
            code === 9 ||
            code === 10 ||
            code === 13 ||
            code === 11 ||
            code === 12) {
            continue;
        }
        if (code === 47) {
            const next = text.charCodeAt(index + 1);
            if (next === 42) {
                const close = text.indexOf("*/", index + 2);
                if (close === -1 || close + 2 > end)
                    return false;
                index = close + 1;
                continue;
            }
            if (next === 47) {
                index += 2;
                while (index < end) {
                    const lineCode = text.charCodeAt(index);
                    if (lineCode === 10 ||
                        lineCode === 13 ||
                        lineCode === 0x2028 ||
                        lineCode === 0x2029) {
                        break;
                    }
                    index += 1;
                }
                continue;
            }
            return false;
        }
        if (code <= 127)
            return false;
        if (text[index]?.trim().length !== 0)
            return false;
    }
    return true;
}
// A statement whose last token closes a block, plus do-while blocks and IIFEs.
function isBlockLikeStatement(node, sourceCode) {
    if (node.type === "DoWhileStatement" && node.body.type === "BlockStatement") {
        return true;
    }
    // JSCS#disallowPaddingNewLinesAfterBlocks treats IIFEs as blocks.
    if (isIIFEStatement(node))
        return true;
    const block = statementTailBlock(node);
    return (block !== null &&
        hasOnlyTrailingSemicolonsOrComments(sourceCode.text, block.end, node.end));
}
/** Statement matchers keyed by the names a padding configuration uses. */
export const statementTypes = {
    "*": { test: () => true },
    "block-like": { test: isBlockLikeStatement },
    class: newKeywordTester("ClassDeclaration", "class"),
    do: newKeywordTester("DoWhileStatement", "do"),
    for: newKeywordTester(["ForStatement", "ForInStatement", "ForOfStatement"], "for"),
    function: {
        nodeTypes: ["FunctionDeclaration"],
        test: (node) => node.type === "FunctionDeclaration",
    },
    if: newKeywordTester("IfStatement", "if"),
    import: newKeywordTester("ImportDeclaration", "import"),
    interface: newKeywordTester("TSInterfaceDeclaration", "interface"),
    "multiline-const": multiline(newKeywordTester("VariableDeclaration", "const")),
    "multiline-let": multiline(newKeywordTester("VariableDeclaration", "let")),
    "multiline-using": multiline({
        nodeTypes: ["VariableDeclaration"],
        test: (node) => node.type === "VariableDeclaration" &&
            (node.kind === "using" || node.kind === "await using"),
    }),
    "multiline-var": multiline(newKeywordTester("VariableDeclaration", "var")),
    return: newKeywordTester("ReturnStatement", "return"),
    switch: newKeywordTester("SwitchStatement", "switch"),
    try: newKeywordTester("TryStatement", "try"),
    type: newKeywordTester("TSTypeAliasDeclaration", "type"),
    while: newKeywordTester(["WhileStatement", "DoWhileStatement"], "while"),
};
