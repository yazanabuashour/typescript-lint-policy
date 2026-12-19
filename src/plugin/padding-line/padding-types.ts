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

/** Fast text check proving at least one blank line immediately follows prevNode before any token or comment. */
export function hasFastBlankLineBetween(
  prevNode: ASTNode,
  nextNode: ASTNode,
  text: string,
): boolean {
  let newlines = 0

  for (let index = prevNode.end; index < nextNode.start; index += 1) {
    const code = text.charCodeAt(index)

    if (code === 10) {
      newlines += 1

      if (newlines >= 2) return true
      continue
    }

    if (code === 32 || code === 9 || code === 13) continue

    return false
  }

  return false
}

/** Return whether at least one blank line separates adjacent statements, splitting runs on comments. */
export function hasPaddingLineBetween(
  prevNode: ASTNode,
  nextNode: ASTNode,
  sourceCode: SourceCode,
  hasExoticNewlines: boolean,
): boolean {
  const text = sourceCode.text

  if (!hasExoticNewlines) {
    let newlines = 0

    for (let index = prevNode.end; index < nextNode.start; index += 1) {
      if (text.charCodeAt(index) === 10) {
        newlines += 1

        if (newlines >= 2) break
      }
    }

    if (newlines < 2 && text.charCodeAt(prevNode.end - 1) !== 59) return false
  }

  let prevToken = getActualLastToken(prevNode, sourceCode)

  if (nextNode.loc.start.line - prevToken.loc.end.line < 2) return false

  do {
    const token = sourceCode.getTokenAfter(prevToken, {
      includeComments: true,
    })

    if (token === null)
      throw new Error("Padding rule invariant: statement token is missing")

    if (token.loc.start.line - prevToken.loc.end.line >= 2) return true

    prevToken = token
  } while (prevToken.range[0] < nextNode.range[0])

  return false
}

/** Report a missing blank line and insert one after any trailing comments of `prevNode`. */
export function reportMissingBlankLine(
  context: RuleContext,
  prevNode: ASTNode,
  nextNode: ASTNode,
): void {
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

export type BlankLinePolicy = "any" | "always"
