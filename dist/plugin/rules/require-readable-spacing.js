import { isBlockLikeStatement } from "../padding-line/block-like.js";
import { containsExoticNewlines, isSingleLine, } from "../padding-line/padding-line-ast.js";
import { hasFastBlankLineBetween, hasPaddingLineBetween, reportMissingBlankLine, } from "../padding-line/padding-types.js";
function unwrapLabels(node) {
    while (node.type === "LabeledStatement")
        node = node.body;
    return node;
}
function declarationType(node) {
    return node.type === "ExportNamedDeclaration"
        ? node.declaration?.type
        : node.type;
}
function needsSpaceAround(node, text, hasExoticNewlines) {
    if (node.parent.type === "Program" && node.type !== "ImportDeclaration")
        return true;
    if (node.type === "FunctionDeclaration")
        return true;
    if (node.type === "ClassDeclaration")
        return text.startsWith("class", node.start);
    if (node.type === "TSInterfaceDeclaration")
        return text.startsWith("interface", node.start);
    if (node.type === "TSTypeAliasDeclaration")
        return text.startsWith("type", node.start);
    if (node.type !== "VariableDeclaration")
        return false;
    return ((node.kind === "await using" ||
        node.kind === "using" ||
        text.startsWith(node.kind, node.start)) &&
        !isSingleLine(node, text, hasExoticNewlines));
}
function needsBlankLine(prev, next, text, hasExoticNewlines) {
    if (prev.type === "ImportDeclaration")
        return next.type !== "ImportDeclaration";
    if (declarationType(prev) === "TSDeclareFunction") {
        const type = declarationType(next);
        if (type === "TSDeclareFunction" || type === "FunctionDeclaration")
            return false;
    }
    return (needsSpaceAround(prev, text, hasExoticNewlines) ||
        needsSpaceAround(next, text, hasExoticNewlines) ||
        next.type === "ReturnStatement" ||
        next.type === "IfStatement" ||
        next.type === "SwitchStatement" ||
        next.type === "TryStatement" ||
        next.type === "ForStatement" ||
        next.type === "ForInStatement" ||
        next.type === "ForOfStatement" ||
        next.type === "WhileStatement" ||
        next.type === "DoWhileStatement" ||
        isBlockLikeStatement(prev, text));
}
/** Restore structural blank lines with whitespace-only fixes; keep local short bindings and overloads grouped. */
export const requireReadableSpacingRule = {
    meta: {
        type: "layout",
        docs: {
            description: "Require readable spacing between declarations and logical statement groups.",
        },
        fixable: "whitespace",
        hasSuggestions: false,
        schema: [],
        messages: {
            expectedBlankLine: "Expected blank line before this statement.",
        },
    },
    createOnce(context) {
        let hasExoticNewlines;
        function verifyList(nodes) {
            if (nodes.length < 2)
                return;
            const sourceCode = context.sourceCode;
            const text = sourceCode.text;
            let prev;
            for (const node of nodes) {
                if (node.type === "TSExportAssignment")
                    continue;
                if (prev && !hasFastBlankLineBetween(prev, node, text)) {
                    hasExoticNewlines ??= containsExoticNewlines(text);
                    if (needsBlankLine(unwrapLabels(prev), unwrapLabels(node), text, hasExoticNewlines) &&
                        !hasPaddingLineBetween(prev, node, sourceCode, hasExoticNewlines)) {
                        reportMissingBlankLine(context, prev, node);
                    }
                }
                prev = node;
            }
        }
        return {
            before() {
                hasExoticNewlines = undefined;
            },
            Program(node) {
                verifyList(node.body);
            },
            BlockStatement(node) {
                verifyList(node.body);
            },
            StaticBlock(node) {
                verifyList(node.body);
            },
            SwitchCase(node) {
                verifyList(node.consequent);
            },
            SwitchStatement(node) {
                verifyList(node.cases);
            },
            TSModuleBlock(node) {
                verifyList(node.body);
            },
        };
    },
};
