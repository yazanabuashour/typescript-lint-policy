import type { ESTree } from "@oxlint/plugins";
type ASTNode = ESTree.Node;
export declare function isBlockLikeStatement(node: ASTNode, text: string): boolean;
export {};
