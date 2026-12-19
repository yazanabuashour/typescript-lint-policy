import type { ESTree, SourceCode } from "@oxlint/plugins";
type ASTNode = ESTree.Node;
export interface NodeTestObject {
    readonly nodeTypes?: readonly string[];
    test: (node: ASTNode, sourceCode: SourceCode, getHasExoticNewlines: () => boolean) => boolean;
}
declare function isBlockLikeStatement(node: ASTNode, sourceCode: SourceCode): boolean;
/** Statement matchers keyed by the names a padding configuration uses. */
export declare const statementTypes: {
    "*": {
        test: () => boolean;
    };
    "block-like": {
        test: typeof isBlockLikeStatement;
    };
    class: NodeTestObject;
    do: NodeTestObject;
    for: NodeTestObject;
    function: {
        nodeTypes: string[];
        test: (node: ESTree.Node) => boolean;
    };
    if: NodeTestObject;
    import: NodeTestObject;
    interface: NodeTestObject;
    "multiline-const": NodeTestObject;
    "multiline-let": NodeTestObject;
    "multiline-using": NodeTestObject;
    "multiline-var": NodeTestObject;
    return: NodeTestObject;
    switch: NodeTestObject;
    try: NodeTestObject;
    type: NodeTestObject;
    while: NodeTestObject;
};
export type StatementType = keyof typeof statementTypes;
export {};
