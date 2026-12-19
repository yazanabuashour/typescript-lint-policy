import type { ESTree, Context as RuleContext, SourceCode } from "@oxlint/plugins";
type ASTNode = ESTree.Node;
/** Fast text check proving at least one blank line immediately follows prevNode before any token or comment. */
export declare function hasFastBlankLineBetween(prevNode: ASTNode, nextNode: ASTNode, text: string): boolean;
/** Return whether at least one blank line separates adjacent statements, splitting runs on comments. */
export declare function hasPaddingLineBetween(prevNode: ASTNode, nextNode: ASTNode, sourceCode: SourceCode, hasExoticNewlines: boolean): boolean;
/** Report a missing blank line and insert one after any trailing comments of `prevNode`. */
export declare function reportMissingBlankLine(context: RuleContext, prevNode: ASTNode, nextNode: ASTNode): void;
export type BlankLinePolicy = "any" | "always";
export {};
