// Derived from ESLint Stylistic's padding-line-between-statements; see NOTICE.md.
import type { CreateRule, ESTree, SourceCode } from "@oxlint/plugins"
import { getPaddingLineSequences, paddingTypes } from "./padding-types.ts"
import type { StatementType } from "./statement-types.ts"
import { statementTypes } from "./statement-types.ts"

type ASTNode = ESTree.Node

interface SelectorOption {
  selector: string
}

type StatementMatcher = StatementType | SelectorOption

type StatementOption = StatementMatcher | StatementMatcher[]

interface PaddingConfiguration {
  blankLine: keyof typeof paddingTypes
  prev: StatementOption
  next: StatementOption
}

/** Padding configurations; for each statement pair, the last match wins. */
export type RuleOptions = readonly PaddingConfiguration[]

type SelectorMatches = ReadonlyMap<string, ReadonlySet<ASTNode>>

type Scope = { upper: Scope; prevNode: ASTNode | null } | null

const statementContainers = new Set([
  "BlockStatement",
  "Program",
  "StaticBlock",
  "SwitchCase",
  "SwitchStatement",
  "TSInterfaceBody",
  "TSModuleBlock",
  "TSTypeLiteral",
])

// Statement types are names; anything else is a selector object.
function isSelectorOption(
  matcher: StatementMatcher,
): matcher is SelectorOption {
  return matcher instanceof Object
}

function matchesStatement(
  node: ASTNode,
  type: StatementOption,
  selectorMatches: SelectorMatches,
  sourceCode: SourceCode,
): boolean {
  let statement = node

  while (statement.type === "LabeledStatement") statement = statement.body

  if (Array.isArray(type))
    return type.some((item) =>
      matchesStatement(statement, item, selectorMatches, sourceCode),
    )

  if (isSelectorOption(type))
    return selectorMatches.get(type.selector)?.has(statement) ?? false

  return statementTypes[type].test(statement, sourceCode)
}

// The last matching configuration wins.
function getPaddingType(
  options: RuleOptions,
  prevNode: ASTNode,
  nextNode: ASTNode,
  selectorMatches: SelectorMatches,
  sourceCode: SourceCode,
): (typeof paddingTypes)[keyof typeof paddingTypes] {
  for (const configure of options.toReversed()) {
    if (
      matchesStatement(prevNode, configure.prev, selectorMatches, sourceCode) &&
      matchesStatement(nextNode, configure.next, selectorMatches, sourceCode)
    ) {
      return paddingTypes[configure.blankLine]
    }
  }

  return paddingTypes.any
}

function collectSelectors(option: StatementOption, selectors: Set<string>) {
  if (Array.isArray(option)) {
    for (const item of option) collectSelectors(item, selectors)

    return
  }

  if (isSelectorOption(option)) selectors.add(option.selector)
}

const meta = {
  type: "layout",
  docs: {
    description: "Require or disallow padding lines between statements",
  },
  fixable: "whitespace",
  hasSuggestions: false,
  schema: [],
  messages: {
    expectedBlankLine: "Expected blank line before this statement.",
  },
} satisfies CreateRule["meta"]

/** Build a padding-line rule from caller-owned, typed options. */
export default function createPaddingLineRule(
  options: RuleOptions,
): CreateRule {
  const selectors = new Set<string>()

  for (const configure of options) {
    collectSelectors(configure.prev, selectors)
    collectSelectors(configure.next, selectors)
  }

  return {
    meta,
    create(context) {
      const sourceCode = context.sourceCode

      const selectorMatches = new Map(
        Array.from(selectors, (selector) => [selector, new Set<ASTNode>()]),
      )

      const pendingPairs: { prevNode: ASTNode; nextNode: ASTNode }[] = []
      let scopeInfo: Scope = null

      function enterScope(): void {
        scopeInfo = { upper: scopeInfo, prevNode: null }
      }

      function exitScope(): void {
        if (scopeInfo) scopeInfo = scopeInfo.upper
      }

      // Pair each statement with the previous statement in the same container.
      function verify(node: ASTNode): void {
        if (!node.parent || !statementContainers.has(node.parent.type)) return

        if (scopeInfo === null)
          throw new Error("Padding rule invariant: statement outside a scope")

        const prevNode = scopeInfo.prevNode

        if (prevNode) pendingPairs.push({ prevNode, nextNode: node })

        scopeInfo.prevNode = node
      }

      // Selector matches are complete only after the whole program is visited.
      function verifyPendingPairs(): void {
        for (const { prevNode, nextNode } of pendingPairs) {
          const type = getPaddingType(
            options,
            prevNode,
            nextNode,
            selectorMatches,
            sourceCode,
          )

          const paddingLines = getPaddingLineSequences(
            prevNode,
            nextNode,
            sourceCode,
          )

          type.verify(context, prevNode, nextNode, paddingLines)
        }
      }

      function verifyThenEnterScope(node: ASTNode): void {
        verify(node)
        enterScope()
      }

      const selectorMatchListeners = Object.fromEntries(
        Array.from(selectorMatches, ([selector, matches]) => [
          selector,
          (node: ASTNode): void => {
            matches.add(node)
          },
        ]),
      )

      return {
        Program: enterScope,
        "Program:exit": () => {
          verifyPendingPairs()
          exitScope()
        },
        BlockStatement: enterScope,
        "BlockStatement:exit": exitScope,
        SwitchStatement: enterScope,
        "SwitchStatement:exit": exitScope,
        SwitchCase: verifyThenEnterScope,
        "SwitchCase:exit": exitScope,
        StaticBlock: enterScope,
        "StaticBlock:exit": exitScope,

        TSInterfaceBody: enterScope,
        "TSInterfaceBody:exit": exitScope,
        TSModuleBlock: enterScope,
        "TSModuleBlock:exit": exitScope,
        TSTypeLiteral: enterScope,
        "TSTypeLiteral:exit": exitScope,
        TSDeclareFunction: verifyThenEnterScope,
        "TSDeclareFunction:exit": exitScope,
        TSMethodSignature: verifyThenEnterScope,
        "TSMethodSignature:exit": exitScope,

        ":statement": verify,
        ...selectorMatchListeners,
      }
    },
  }
}
