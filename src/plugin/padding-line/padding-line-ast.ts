// Token and node helpers for the padding-line engine; see NOTICE.md.
import type {
  ESTree,
  Token as SyntaxToken,
  Comment,
  Location,
} from "@oxlint/plugins"

type Token = SyntaxToken | Comment

/** Test a closing brace without treating comment text as punctuation. */
export const isClosingBraceToken = (token: Token): boolean =>
  token.type === "Punctuator" && token.value === "}"

/** Test a semicolon without treating comment text as punctuation. */
export const isSemicolonToken = (token: Token): boolean =>
  token.type === "Punctuator" && token.value === ";"

/** Filter the optional final semicolon when identifying block-like statements. */
export const isNotSemicolonToken = (token: Token): boolean =>
  !isSemicolonToken(token)

/** Compare token/node boundaries, including attached comments. */
export const isTokenOnSameLine = (
  left: { loc: Location },
  right: { loc: Location },
): boolean => left.loc.end.line === right.loc.start.line

/** Recognize declarations and expressions used by the IIFE matcher. */
export const isFunction = (node: ESTree.Node): boolean =>
  node.type === "FunctionDeclaration" ||
  node.type === "FunctionExpression" ||
  node.type === "ArrowFunctionExpression"

/** A statement is single-line when it starts and ends on the same line. */
export const isSingleLine = (node: ESTree.Node): boolean =>
  node.loc.start.line === node.loc.end.line

/** Unwrap optional chaining before checking IIFE syntax. */
export const skipChainExpression = (node: ESTree.Node): ESTree.Node =>
  node.type === "ChainExpression" ? node.expression : node

/** Only a program or function-body expression can begin a directive prologue. */
