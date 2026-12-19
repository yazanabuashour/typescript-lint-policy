import type { ESTree, Token as SyntaxToken, Comment, Location } from "@oxlint/plugins";
type Token = SyntaxToken | Comment;
/** Test a semicolon without treating comment text as punctuation. */
export declare const isSemicolonToken: (token: Token) => boolean;
/** Compare token/node boundaries, including attached comments. */
export declare const isTokenOnSameLine: (left: {
    loc: Location;
}, right: {
    loc: Location;
}) => boolean;
/** Recognize declarations and expressions used by the IIFE matcher. */
export declare const isFunction: (node: ESTree.Node) => boolean;
/** A statement is single-line when it starts and ends on the same line. */
export declare function isSingleLine(node: ESTree.Node, sourceText?: string, hasExoticNewlines?: boolean): boolean;
/** Return whether source text uses CR or Unicode line separators outside plain LF. */
export declare function containsExoticNewlines(text: string): boolean;
/** Unwrap optional chaining before checking IIFE syntax. */
export declare const skipChainExpression: (node: ESTree.Node) => ESTree.Node;
export {};
