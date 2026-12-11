// Derived from ESLint Stylistic's padding-line-between-statements; see NOTICE.md.
import type {
  Comment,
  ESTree,
  Location,
  Context as RuleContext,
  SourceCode,
  Token as SyntaxToken,
} from "@oxlint/plugins"
import {
  isSemicolonToken,
  isSingleLine,
  isTokenOnSameLine,
} from "./padding-line-ast.ts"

type ASTNode = ESTree.Node

type Token = SyntaxToken | Comment

type PaddingLines = [Token, Token][]

// In semicolon-less style, `foo()\n;[1].forEach(bar)` ends `foo()` before the `;`.
function getActualLastToken(node: ASTNode, sourceCode: SourceCode): Token {
  const semiToken = sourceCode.getLastToken(node)

  if (semiToken === null)
    throw new Error("Padding rule invariant: statement has no tokens")

  const prevToken = sourceCode.getTokenBefore(semiToken)
  const nextToken = sourceCode.getTokenAfter(semiToken)

  const isSemicolonLessStyle =
    prevToken &&
    nextToken &&
    prevToken.range[0] >= node.range[0] &&
    isSemicolonToken(semiToken) &&
    !isTokenOnSameLine(prevToken, semiToken) &&
    isTokenOnSameLine(semiToken, nextToken)

  return isSemicolonLessStyle ? prevToken : semiToken
}

function getReportLoc(node: ASTNode, sourceCode: SourceCode): Location {
  if (isSingleLine(node)) return node.loc

  const line = node.loc.start.line
  const sourceLine = sourceCode.lines[line - 1]

  if (sourceLine === undefined)
    throw new Error("Padding rule invariant: statement source line is missing")

  return {
    start: node.loc.start,
    end: {
      line,
      column: sourceLine.length,
    },
  }
}

function verifyForAny(): void {
  // Any spacing is allowed.
}

// The fix inserts the blank line after any trailing comments of `prevNode`.
function verifyForAlways(
  context: RuleContext,
  prevNode: ASTNode,
  nextNode: ASTNode,
  paddingLines: PaddingLines,
): void {
  if (paddingLines.length > 0) return

  context.report({
    node: nextNode,
    messageId: "expectedBlankLine",
    loc: getReportLoc(nextNode, context.sourceCode),
    fix(fixer) {
      const sourceCode = context.sourceCode
      let prevToken = getActualLastToken(prevNode, sourceCode)

      const nextToken =
        sourceCode.getFirstTokenBetween(prevToken, nextNode, {
          includeComments: true,
          // Same-line comments trail `prevNode`; move past them and keep looking.
          filter(token) {
            if (isTokenOnSameLine(prevToken, token)) {
              prevToken = token

              return false
            }

            return true
          },
        }) ?? nextNode

      const insertText = isTokenOnSameLine(prevToken, nextToken) ? "\n\n" : "\n"

      return fixer.insertTextAfter(prevToken, insertText)
    },
  })
}

/** Blank-line policies, each with a `verify` that reports and fixes violations. */
export const paddingTypes = {
  any: { verify: verifyForAny },
  always: { verify: verifyForAlways },
}

/** Token pairs with at least one blank line between them; comments split runs. */
export function getPaddingLineSequences(
  prevNode: ASTNode,
  nextNode: ASTNode,
  sourceCode: SourceCode,
): PaddingLines {
  const pairs: PaddingLines = []
  let prevToken = getActualLastToken(prevNode, sourceCode)

  if (nextNode.loc.start.line - prevToken.loc.end.line >= 2) {
    do {
      const token = sourceCode.getTokenAfter(prevToken, {
        includeComments: true,
      })

      if (token === null)
        throw new Error("Padding rule invariant: statement token is missing")

      if (token.loc.start.line - prevToken.loc.end.line >= 2)
        pairs.push([prevToken, token])

      prevToken = token
    } while (prevToken.range[0] < nextNode.range[0])
  }

  return pairs
}
