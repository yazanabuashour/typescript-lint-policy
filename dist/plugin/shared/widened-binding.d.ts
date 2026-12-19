import type { ESTree, SourceCode, Variable } from "@oxlint/plugins";
import type { TypeAliasEnvironment } from "./type-alias-resolution.ts";
import { type BroadTypeKind, type KnownValueEvidence } from "./widening-assertion-types.ts";
export type WidenedBinding = {
    readonly broadKind: BroadTypeKind;
    readonly evidence: KnownValueEvidence;
    readonly declaredAt: number;
    readonly boundary: ESTree.Node | null;
};
export declare function functionBoundary(node: ESTree.Node): ESTree.Node | null;
/** Fast AST check proving whether any lexical const in the same function boundary could widen `name`. */
export declare function mayHaveWidenedConstBinding(node: ESTree.Node, name: string, boundary: ESTree.Node | null): boolean;
export declare function widenedBinding(variable: Variable, sourceCode: SourceCode, getEnvironment: () => TypeAliasEnvironment): WidenedBinding | null;
