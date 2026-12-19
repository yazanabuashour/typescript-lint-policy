// Derived from ESLint Stylistic's padding-line-between-statements; see NOTICE.md.
import type { CreateOnceRule, ESTree, SourceCode } from "@oxlint/plugins"
import { containsExoticNewlines } from "./padding-line-ast.ts"
import {
  type BlankLinePolicy,
  hasFastBlankLineBetween,
  hasPaddingLineBetween,
  reportMissingBlankLine,
} from "./padding-types.ts"
import type { NodeTestObject, StatementType } from "./statement-types.ts"
import { statementTypes } from "./statement-types.ts"

type ASTNode = ESTree.Node

interface PredicateMatcher {
  readonly test: (node: ASTNode, sourceCode: SourceCode) => boolean
}

type StatementMatcher = StatementType | PredicateMatcher

type StatementOption = StatementMatcher | readonly StatementMatcher[]

interface PaddingConfiguration {
  blankLine: BlankLinePolicy
  prev: StatementOption
  next: StatementOption
}

/** Padding configurations; for each statement pair, the last match wins. */
export type RuleOptions = readonly PaddingConfiguration[]

type MatcherFn = (
  statement: ASTNode,
  sourceCode: SourceCode,
  getHasExoticNewlines: () => boolean,
) => boolean

type CompiledMatcher = MatcherFn | null

interface CompiledConfiguration {
  readonly blankLine: BlankLinePolicy
  readonly prev: CompiledMatcher
  readonly next: CompiledMatcher
}

function isStatementList(
  option: StatementOption,
): option is readonly StatementMatcher[] {
  return Array.isArray(option)
}

function isPredicateMatcher(
  matcher: StatementMatcher,
): matcher is PredicateMatcher {
  return matcher instanceof Object
}

function compileMatcher(option: StatementOption): CompiledMatcher {
  if (option === "*") return null

  if (isStatementList(option)) {
    const byType = new Map<string, MatcherFn[]>()
    const fallback: MatcherFn[] = []

    for (const item of option) {
      if (item === "*") return null

      if (isPredicateMatcher(item)) {
        fallback.push(item.test)
        continue
      }

      const tester: NodeTestObject = statementTypes[item]

      if (tester.nodeTypes === undefined) {
        fallback.push(tester.test)
        continue
      }

      for (const nodeType of tester.nodeTypes) {
        let matchers = byType.get(nodeType)

        if (matchers === undefined) {
          matchers = []
          byType.set(nodeType, matchers)
        }

        matchers.push(tester.test)
      }
    }

    return (statement, sourceCode, getHasExoticNewlines) => {
      const typed = byType.get(statement.type)

      if (typed !== undefined) {
        for (let index = 0; index < typed.length; index += 1) {
          if (typed[index]?.(statement, sourceCode, getHasExoticNewlines)) {
            return true
          }
        }
      }

      for (let index = 0; index < fallback.length; index += 1) {
        if (fallback[index]?.(statement, sourceCode, getHasExoticNewlines)) {
          return true
        }
      }

      return false
    }
  }

  if (isPredicateMatcher(option)) return option.test

  return statementTypes[option].test
}

function isPairedStatementChild(node: ASTNode): boolean {
  const type = node.type

  return (
    type.endsWith("Statement") ||
    type.endsWith("Declaration") ||
    type === "SwitchCase" ||
    type === "TSDeclareFunction" ||
    type === "TSMethodSignature"
  )
}

function unwrapLabels(node: ASTNode): ASTNode {
  let statement = node

  while (statement.type === "LabeledStatement") statement = statement.body

  return statement
}

// The last matching configuration wins; callers pass pre-reversed compiled options.
function getPaddingPolicy(
  reversedOptions: readonly CompiledConfiguration[],
  prevNode: ASTNode,
  nextNode: ASTNode,
  sourceCode: SourceCode,
  getHasExoticNewlines: () => boolean,
): BlankLinePolicy {
  const prevStatement = unwrapLabels(prevNode)
  const nextStatement = unwrapLabels(nextNode)

  for (let index = 0; index < reversedOptions.length; index += 1) {
    const configure = reversedOptions[index]

    if (
      configure !== undefined &&
      (configure.prev === null ||
        configure.prev(prevStatement, sourceCode, getHasExoticNewlines)) &&
      (configure.next === null ||
        configure.next(nextStatement, sourceCode, getHasExoticNewlines))
    ) {
      return configure.blankLine
    }
  }

  return "any"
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
} satisfies CreateOnceRule["meta"]

/** Build a padding-line rule from caller-owned, typed options. */
export default function createPaddingLineRule(
  options: RuleOptions,
): CreateOnceRule {
  const reversedOptions: readonly CompiledConfiguration[] = options
    .toReversed()
    .map((configure) => ({
      blankLine: configure.blankLine,
      prev: compileMatcher(configure.prev),
      next: compileMatcher(configure.next),
    }))

  return {
    meta,
    createOnce(context) {
      let hasExoticNewlines: boolean | null = null

      const getHasExoticNewlines = (): boolean => {
        hasExoticNewlines ??= containsExoticNewlines(context.sourceCode.text)

        return hasExoticNewlines
      }

      function verifyList(nodes: readonly ASTNode[]): void {
        if (nodes.length < 2) return

        const sourceCode = context.sourceCode
        const text = sourceCode.text
        let prevNode: ASTNode | null = null

        for (let index = 0; index < nodes.length; index += 1) {
          const node = nodes[index]

          if (node === undefined || !isPairedStatementChild(node)) continue

          if (prevNode !== null) {
            if (!hasFastBlankLineBetween(prevNode, node, text)) {
              const policy = getPaddingPolicy(
                reversedOptions,
                prevNode,
                node,
                sourceCode,
                getHasExoticNewlines,
              )

              if (
                policy === "always" &&
                !hasPaddingLineBetween(
                  prevNode,
                  node,
                  sourceCode,
                  getHasExoticNewlines(),
                )
              ) {
                reportMissingBlankLine(context, prevNode, node)
              }
            }
          }

          prevNode = node
        }
      }

      return {
        before() {
          hasExoticNewlines = null
        },
        Program(node) {
          verifyList(node.body)
        },
        BlockStatement(node) {
          verifyList(node.body)
        },
        StaticBlock(node) {
          verifyList(node.body)
        },
        SwitchCase(node) {
          verifyList(node.consequent)
        },
        SwitchStatement(node) {
          verifyList(node.cases)
        },
        TSInterfaceBody(node) {
          verifyList(node.body)
        },
        TSModuleBlock(node) {
          verifyList(node.body)
        },
        TSTypeLiteral(node) {
          verifyList(node.members)
        },
      }
    },
  }
}
