import { defineRule } from "@oxlint/plugins"

import {
  createTypeAliasEnvironment,
  resolvesToKeywordType,
  type TypeAliasEnvironment,
} from "../shared/type-alias-resolution.ts"

/** Ban named aliases that merely conceal TypeScript's unknown top type. */
export const noUnknownTypeAliasesRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow type aliases whose resolved type is unknown; unknown must remain visible at an allowed boundary.",
    },
    messages: {
      unknownAlias:
        "Type alias `{{alias}}` hides `unknown`. Keep `unknown` explicit at the parsing boundary or on an allowed `cause` field; otherwise use the parsed owner type.",
    },
  },
  createOnce(context) {
    const getEnvironment = (): TypeAliasEnvironment =>
      createTypeAliasEnvironment(
        context.sourceCode.ast,
        context.sourceCode.visitorKeys,
        context.sourceCode.text,
      )

    return {
      TSTypeAliasDeclaration(node) {
        if (
          !resolvesToKeywordType(
            node.typeAnnotation,
            "TSUnknownKeyword",
            getEnvironment,
          )
        )
          return
        context.report({
          node: node.id,
          messageId: "unknownAlias",
          data: { alias: node.id.name },
        })
      },
    }
  },
})
