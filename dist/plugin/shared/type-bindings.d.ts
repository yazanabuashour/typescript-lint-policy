import type { ESTree } from "@oxlint/plugins";
import { type VisitorKeys } from "./ast.ts";
export type TypeScope = ESTree.Node;
export type TypeBinding = {
    readonly declaration: ESTree.Node;
    readonly scope: TypeScope;
};
/** Fast check proving whether a file can contain any `type Name = ...` declaration. */
export declare function mayHaveTypeAliasDeclaration(text: string): boolean;
/** Collect every lexical type declaration, import binding, and class binding in a program. */
export declare function collectTypeBindings(program: ESTree.Program, visitorKeys: VisitorKeys, bindingsByName: Map<string, TypeBinding[]>, aliasNames: Set<string>, sourceText?: string): void;
