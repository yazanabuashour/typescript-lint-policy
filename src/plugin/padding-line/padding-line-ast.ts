// Token and node helpers for the padding-line engine; see NOTICE.md.
import type {
  ESTree,
  Token as SyntaxToken,
  Comment,
  Location,
} from "@oxlint/plugins"

type Token = SyntaxToken | Comment

/** Test a semicolon without treating comment text as punctuation. */
export const isSemicolonToken = (token: Token): boolean =>
  token.type === "Punctuator" && token.value === ";"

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
export function isSingleLine(
  node: ESTree.Node,
  sourceText?: string,
  hasExoticNewlines = true,
): boolean {
  if (sourceText !== undefined && !hasExoticNewlines) {
    const newline = sourceText.indexOf("\n", node.start)

    return newline === -1 || newline >= node.end
  }

  return node.loc.start.line === node.loc.end.line
}

/** Return whether source text uses CR or Unicode line separators outside plain LF. */
export function containsExoticNewlines(text: string): boolean {
  return (
    text.includes("\r") || text.includes("\u2028") || text.includes("\u2029")
  )
}

/** Unwrap optional chaining before checking IIFE syntax. */
export const skipChainExpression = (node: ESTree.Node): ESTree.Node =>
  node.type === "ChainExpression" ? node.expression : node
