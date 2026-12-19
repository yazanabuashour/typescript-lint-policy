import { defineRule } from "@oxlint/plugins"
import type { ESTree } from "@oxlint/plugins"
import { hasAsciiEscape } from "../shared/ast.ts"

const FORBIDDEN_SYMBOL_PATTERN = /[sS][hH][aA][pP][eE]/u

function containsForbiddenSymbolName(name: string): boolean {
  return name.length >= 5 && FORBIDDEN_SYMBOL_PATTERN.test(name)
}

/** Return whether an identifier names a statically accessed member owned by another value. */
function isBorrowedMemberName(node: ESTree.Node): boolean {
  const parent = node.parent

  if (parent === null || parent.type !== "MemberExpression") return false

  return parent.property === node && parent.computed === false
}

/** Ban the case-insensitive substring "shape" in every JavaScript and TypeScript symbol name. */
export const noForbiddenTermInSymbolNamesRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        'Disallow the case-insensitive substring "shape" in JavaScript, TypeScript, private, and JSX symbol names.',
    },
    messages: {
      forbiddenSymbolName:
        'Rename symbol "{{name}}" for its domain role; "shape" describes structure rather than ownership.',
    },
  },
  createOnce(context) {
    const reportForbiddenSymbolName = (
      node: ESTree.Node & { name: string },
    ) => {
      if (!containsForbiddenSymbolName(node.name) || isBorrowedMemberName(node))
        return
      context.report({
        node,
        messageId: "forbiddenSymbolName",
        data: { name: node.name },
      })
    }

    return {
      before() {
        const text = context.sourceCode.text

        return FORBIDDEN_SYMBOL_PATTERN.test(text) || hasAsciiEscape(text)
      },
      Identifier: reportForbiddenSymbolName,
      PrivateIdentifier: reportForbiddenSymbolName,
      JSXIdentifier: reportForbiddenSymbolName,
    }
  },
})
