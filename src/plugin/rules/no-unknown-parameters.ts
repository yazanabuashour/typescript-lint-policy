import { defineRule, type ESTree } from "@oxlint/plugins"
import {
  functionParameterBindingName,
  functionParameterTypeAnnotation,
} from "../shared/function-parameters.ts"
import {
  createTypeAliasEnvironment,
  resolvesToKeywordType,
  type TypeAliasEnvironment,
} from "../shared/type-alias-resolution.ts"
import { mayHaveTypeAliasDeclaration } from "../shared/type-bindings.ts"

type ParameterOwner =
  | ESTree.ArrowFunctionExpression
  | ESTree.Function
  | ESTree.TSCallSignatureDeclaration
  | ESTree.TSConstructSignatureDeclaration
  | ESTree.TSConstructorType
  | ESTree.TSFunctionType
  | ESTree.TSMethodSignature

/** Disallow unknown inputs except error causes and the exact subject of a predicate. */
export const noUnknownParametersRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow explicitly unknown function parameters except `cause` and type-predicate subjects; decode unknown input at its I/O boundary instead.",
    },
    messages: {
      unknownParameter:
        "Parameter `{{parameter}}` leaves input unparsed. Accept a named domain type; run the expected schema or parser at the I/O boundary before calling this function.",
    },
  },
  createOnce(context) {
    let environment: TypeAliasEnvironment | null = null
    let fileMayHaveTypeAlias = false

    const getEnvironment = (): TypeAliasEnvironment => {
      environment ??= createTypeAliasEnvironment(
        context.sourceCode.ast,
        context.sourceCode.visitorKeys,
        context.sourceCode.text,
      )

      return environment
    }

    const checkParameters = (node: ParameterOwner) => {
      const predicate = node.returnType?.typeAnnotation

      for (const parameter of node.params) {
        const annotation = functionParameterTypeAnnotation(parameter)

        if (
          !annotation ||
          !resolvesToKeywordType(
            annotation.typeAnnotation,
            "TSUnknownKeyword",
            getEnvironment,
            fileMayHaveTypeAlias,
          )
        )
          continue
        const name = functionParameterBindingName(parameter, context.sourceCode)

        if (name === "cause") continue

        if (
          predicate?.type === "TSTypePredicate" &&
          predicate.parameterName.type === "Identifier" &&
          predicate.parameterName.name === name
        )
          continue
        context.report({
          node: annotation.typeAnnotation,
          messageId: "unknownParameter",
          data: { parameter: name },
        })
      }
    }

    return {
      before() {
        environment = null
        const text = context.sourceCode.text

        if (!text.includes("unknown")) return false
        fileMayHaveTypeAlias = mayHaveTypeAliasDeclaration(text)

        return true
      },
      after() {
        environment = null
      },
      ArrowFunctionExpression: checkParameters,
      FunctionDeclaration: checkParameters,
      FunctionExpression: checkParameters,
      TSCallSignatureDeclaration: checkParameters,
      TSConstructSignatureDeclaration: checkParameters,
      TSConstructorType: checkParameters,
      TSDeclareFunction: checkParameters,
      TSEmptyBodyFunctionExpression: checkParameters,
      TSFunctionType: checkParameters,
      TSMethodSignature: checkParameters,
    }
  },
})
