import type { ESTree } from "@oxlint/plugins"
import { defineRule } from "@oxlint/plugins"
import {
  isInsideBroadEffectHandler,
  tagMemberFromComparison,
} from "./tagged-values.ts"

const equalityOperators = new Set(["==", "===", "!=", "!=="])

function isLiteral(node: ESTree.Node): boolean {
  return (
    node.type === "Literal" ||
    (node.type === "TemplateLiteral" && node.expressions.length === 0)
  )
}

export const preferEffectMatchRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Use Match from Effect for chained literal ternaries over the same value.",
    },
    messages: {
      preferMatch:
        "Use Match from Effect instead of a chained literal ternary.",
    },
  },
  createOnce(context) {
    function comparedValue(node: ESTree.Expression): string | undefined {
      if (
        node.type !== "BinaryExpression" ||
        !equalityOperators.has(node.operator)
      )
        return undefined

      if (isLiteral(node.left)) return context.sourceCode.getText(node.right)

      if (isLiteral(node.right)) return context.sourceCode.getText(node.left)

      return undefined
    }

    return {
      ConditionalExpression(node) {
        // Tagged catch branches belong to catchTag/catchReason, not Match.
        if (
          node.test.type === "BinaryExpression" &&
          node.test.operator !== "in" &&
          tagMemberFromComparison(node.test) !== undefined &&
          isInsideBroadEffectHandler(node)
        )
          return

        if (node.parent?.type === "ConditionalExpression") return

        const value = comparedValue(node.test)

        if (value === undefined) return

        let alternate = node.alternate
        let literalChecks = 1

        while (alternate.type === "ConditionalExpression") {
          if (comparedValue(alternate.test) !== value) return

          literalChecks += 1
          alternate = alternate.alternate
        }

        if (literalChecks > 1) {
          context.report({ node, messageId: "preferMatch" })
        }
      },
    }
  },
})
