import type { ESTree } from "@oxlint/plugins"
import { defineRule } from "@oxlint/plugins"
import { resolveVariable } from "../shared/scope.ts"
import {
  createTypeAliasEnvironment,
  type TypeAliasEnvironment,
} from "../shared/type-alias-resolution.ts"
import {
  functionBoundary,
  mayHaveWidenedConstBinding,
  widenedBinding,
} from "../shared/widened-binding.ts"
import {
  assertedExpression,
  assertionIsNarrower,
} from "../shared/widening-assertion-types.ts"

function isTriviallyBroadAssertionType(type: ESTree.TSType): boolean {
  let current = type

  while (current.type === "TSParenthesizedType") {
    current = current.typeAnnotation
  }

  return (
    current.type === "TSUnknownKeyword" ||
    current.type === "TSAnyKeyword" ||
    current.type === "TSObjectKeyword"
  )
}

/** Detect immutable local bindings that erase a known type and are later asserted back to a narrower type. */
export const noWidenThenAssertRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow local const flows that explicitly widen a known value before asserting the widened binding to a narrower type.",
    },
    messages: {
      widenThenAssert:
        'Binding "{{name}}" discards type evidence and later recreates it with an assertion. Keep the precise type from initialization through use; parse boundary input once.',
    },
  },
  createOnce(context) {
    const getEnvironment = (): TypeAliasEnvironment =>
      createTypeAliasEnvironment(
        context.sourceCode.ast,
        context.sourceCode.visitorKeys,
        context.sourceCode.text,
      )

    const checkAssertion = (
      node: ESTree.TSAsExpression | ESTree.TSTypeAssertion,
    ) => {
      const expression = assertedExpression(node)

      if (
        expression.type !== "Identifier" ||
        isTriviallyBroadAssertionType(node.typeAnnotation)
      )
        return

      const boundary = functionBoundary(node)

      if (!mayHaveWidenedConstBinding(node, expression.name, boundary)) return

      const variable = resolveVariable(context.sourceCode, expression)

      if (variable === null) return

      const widened = widenedBinding(
        variable,
        context.sourceCode,
        getEnvironment,
      )

      if (
        widened === null ||
        node.start <= widened.declaredAt ||
        boundary !== widened.boundary ||
        !assertionIsNarrower(
          context.sourceCode.text,
          widened.broadKind,
          widened.evidence,
          node.typeAnnotation,
          getEnvironment(),
        )
      ) {
        return
      }

      context.report({
        node,
        messageId: "widenThenAssert",
        data: { name: expression.name },
      })
    }

    return {
      TSAsExpression: checkAssertion,
      TSTypeAssertion: checkAssertion,
    }
  },
})
