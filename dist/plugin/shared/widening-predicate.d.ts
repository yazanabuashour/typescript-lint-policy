import type { ESTree, SourceCode } from "@oxlint/plugins";
import { type FunctionSignature } from "./known-evidence.ts";
import type { TypeEnvironment } from "./type-environment.ts";
export declare function sourceKeyName(sourceCode: SourceCode, key: ESTree.PropertyKey): string;
export declare function functionOwnerName(sourceCode: SourceCode, owner: FunctionSignature | null): string;
export declare function isLocalCallableExpression(callee: ESTree.CallExpression["callee"]): boolean;
/** Record a type predicate whose subject accepts `unknown`; returns true if invoked directly as an inline IIFE. */
export declare function registerUnknownTypePredicate(predicate: ESTree.TSTypePredicate, sourceCode: SourceCode, predicateNames: Set<string>): boolean;
/** Filter candidate calls down to those whose callee can target an unknown-accepting type predicate. */
export declare function isCandidatePredicateCall(node: ESTree.CallExpression, predicateNames: ReadonlySet<string>, hasInlinePredicate: boolean): boolean;
/** Calls are intentionally limited to explicit, same-file predicate signatures. */
export declare function knownPredicateArgument(sourceCode: SourceCode, node: ESTree.CallExpression, environment: TypeEnvironment): {
    owner: FunctionSignature;
    argument: ESTree.Expression;
    parameter: string;
} | null;
