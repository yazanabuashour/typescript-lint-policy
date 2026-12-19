import type { ESTree } from "@oxlint/plugins";
export type AstNode = ESTree.Node;
export type VisitorKeys = Readonly<Record<string, readonly string[]>>;
/** Visit every AST child using Oxlint visitor keys without following parent pointers. */
export declare function forEachChildNode(node: AstNode, visitorKeys: VisitorKeys, visit: (child: AstNode) => void): void;
export declare function unwrapExpression(node: AstNode): AstNode;
export declare function unwrapExpression(node: AstNode | null | undefined): AstNode | null;
export declare function getPropertyName(expression: AstNode | null | undefined): string | null;
/** Resolve public dot properties and string-literal computed properties, not variable keys. */
export declare function getMemberPropertyName(member: ESTree.MemberExpression): string | null;
export declare function isIdentifier(node: AstNode | null, name?: string): boolean;
export declare function literalStringValue(expression: AstNode | null | undefined): string | null;
/** Return whether source text contains an escape or line continuation that can alter an ASCII identifier or string literal. */
export declare function hasAsciiEscape(text: string): boolean;
