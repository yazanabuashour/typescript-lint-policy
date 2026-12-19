import createPaddingLineRule from "../padding-line/padding-line-between-statements.js";
const topLevelNonImport = {
    test: (node) => node.parent?.type === "Program" && node.type !== "ImportDeclaration",
};
const overloadSignature = {
    test: (node) => node.type === "TSDeclareFunction" ||
        (node.type === "ExportNamedDeclaration" &&
            node.declaration?.type === "TSDeclareFunction"),
};
const overloadOrFunction = {
    test: (node) => node.type === "TSDeclareFunction" ||
        node.type === "FunctionDeclaration" ||
        (node.type === "ExportNamedDeclaration" &&
            (node.declaration?.type === "TSDeclareFunction" ||
                node.declaration?.type === "FunctionDeclaration")),
};
const paddingRule = createPaddingLineRule([
    { blankLine: "always", prev: "import", next: "*" },
    { blankLine: "always", prev: "*", next: topLevelNonImport },
    { blankLine: "always", prev: topLevelNonImport, next: "*" },
    {
        blankLine: "always",
        prev: "*",
        next: ["function", "class", "interface", "type"],
    },
    {
        blankLine: "always",
        prev: ["function", "class", "interface", "type"],
        next: "*",
    },
    {
        blankLine: "always",
        prev: "*",
        next: [
            "multiline-const",
            "multiline-let",
            "multiline-var",
            "multiline-using",
        ],
    },
    {
        blankLine: "always",
        prev: [
            "multiline-const",
            "multiline-let",
            "multiline-var",
            "multiline-using",
        ],
        next: "*",
    },
    {
        blankLine: "always",
        prev: "*",
        next: ["return", "if", "switch", "try", "for", "while", "do"],
    },
    { blankLine: "always", prev: "block-like", next: "*" },
    { blankLine: "any", prev: "import", next: "import" },
    { blankLine: "any", prev: overloadSignature, next: overloadOrFunction },
]);
/** Restore structural blank lines with whitespace-only fixes; keep local short bindings and overloads grouped. */
export const requireReadableSpacingRule = {
    ...paddingRule,
    meta: {
        ...paddingRule.meta,
        docs: {
            description: "Require readable spacing between declarations and logical statement groups.",
        },
    },
};
