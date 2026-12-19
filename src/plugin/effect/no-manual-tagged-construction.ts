import type { ESTree } from "@oxlint/plugins"
import { defineRule } from "@oxlint/plugins"
import { hasAsciiEscape } from "../shared/ast.ts"
import {
  isMatchPatternObject,
  isStringLiteral,
  propertyName,
} from "./tagged-values.ts"

function isPlainProperty(
  property: ESTree.ObjectPropertyKind,
): property is ESTree.ObjectProperty {
  return (
    property.type === "Property" && !property.method && property.kind === "init"
  )
}

export const noManualTaggedConstructionRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Construct tagged values with their existing Effect constructor instead of writing `_tag` manually.",
    },
    messages: {
      manualConstruction:
        "Use the existing Schema tagged `.make`, tagged class/error constructor, or Data.taggedEnum variant constructor instead of writing a literal `_tag` object.",
    },
  },
  createOnce(context) {
    return {
      before() {
        const text = context.sourceCode.text

        return text.includes("_tag") || hasAsciiEscape(text)
      },
      ObjectExpression(node) {
        if (isMatchPatternObject(node)) return

        const tag = node.properties.find(
          (property) =>
            isPlainProperty(property) &&
            propertyName(property) === "_tag" &&
            isStringLiteral(property.value),
        )

        if (tag !== undefined) {
          context.report({ node: tag, messageId: "manualConstruction" })
        }
      },
    }
  },
})
