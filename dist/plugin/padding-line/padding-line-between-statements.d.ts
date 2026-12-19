import type { CreateOnceRule, ESTree, SourceCode } from "@oxlint/plugins";
import { type BlankLinePolicy } from "./padding-types.ts";
import type { StatementType } from "./statement-types.ts";
type ASTNode = ESTree.Node;
interface PredicateMatcher {
    readonly test: (node: ASTNode, sourceCode: SourceCode) => boolean;
}
type StatementMatcher = StatementType | PredicateMatcher;
type StatementOption = StatementMatcher | readonly StatementMatcher[];
interface PaddingConfiguration {
    blankLine: BlankLinePolicy;
    prev: StatementOption;
    next: StatementOption;
}
/** Padding configurations; for each statement pair, the last match wins. */
export type RuleOptions = readonly PaddingConfiguration[];
/** Build a padding-line rule from caller-owned, typed options. */
export default function createPaddingLineRule(options: RuleOptions): CreateOnceRule;
export {};
