import type { ESTree, SourceCode, Variable } from "@oxlint/plugins";
/** Resolve a local binding by scope, not by identifier spelling. */
export declare function resolveArrayBinding(sourceCode: SourceCode, node: ESTree.Node): Variable | null;
/** Match a static method name (including computed string literals) against an allowed set without allocating on misses. */
export declare function matchArrayMethod(node: ESTree.Node, names: ReadonlySet<string>): {
    readonly name: string;
    readonly object: ESTree.Node;
} | null;
/** Recognize local array evidence; unknown receivers and iterator pipelines are deliberately excluded. */
export declare function isKnownArrayExpression(sourceCode: SourceCode, node: ESTree.Node, visited?: Set<Variable>): boolean;
