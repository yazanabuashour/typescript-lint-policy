import type { ESTree } from "@oxlint/plugins"
import { defineRule } from "@oxlint/plugins"
import { hasAsciiEscape } from "../shared/ast.ts"
import {
  createTypeEnvironment,
  TRANSPARENT_WRAPPERS,
  type TypeEnvironment,
  typeReferenceName,
} from "../shared/type-environment.ts"
import {
  classifyUnsafeDictionary,
  classifyUnsafeDictionaryValue,
} from "../shared/unsafe-dictionary.ts"
import { visibleTypeAlias } from "../shared/type-alias-resolution.ts"
import { mayHaveTypeAliasDeclaration } from "../shared/type-bindings.ts"

const typeNodeKinds: ReadonlySet<string> = new Set([
  "JSDocNonNullableType",
  "JSDocNullableType",
  "JSDocUnknownType",
  "TSAnyKeyword",
  "TSArrayType",
  "TSBigIntKeyword",
  "TSBooleanKeyword",
  "TSConditionalType",
  "TSConstructorType",
  "TSFunctionType",
  "TSImportType",
  "TSIndexedAccessType",
  "TSInferType",
  "TSIntersectionType",
  "TSIntrinsicKeyword",
  "TSLiteralType",
  "TSMappedType",
  "TSNamedTupleMember",
  "TSNeverKeyword",
  "TSNullKeyword",
  "TSNumberKeyword",
  "TSObjectKeyword",
  "TSParenthesizedType",
  "TSStringKeyword",
  "TSSymbolKeyword",
  "TSTemplateLiteralType",
  "TSThisType",
  "TSTupleType",
  "TSTypeLiteral",
  "TSTypeOperator",
  "TSTypePredicate",
  "TSTypeQuery",
  "TSTypeReference",
  "TSUndefinedKeyword",
  "TSUnionType",
  "TSUnknownKeyword",
  "TSVoidKeyword",
])

function isTypeNode(node: ESTree.Node): node is ESTree.TSType {
  return typeNodeKinds.has(node.type)
}

function isInsideTypeAliasDeclaration(node: ESTree.Node): boolean {
  let current: ESTree.Node | null = node.parent

  while (current !== null && current.type !== "Program") {
    if (current.type === "TSTypeAliasDeclaration") return true
    current = current.parent
  }

  return false
}

function isPlainAliasConsumerUse(
  node: ESTree.TSType,
  environment: TypeEnvironment,
): boolean {
  if (node.type !== "TSTypeReference" || node.typeArguments?.params.length)
    return false
  const name = typeReferenceName(node)

  return (
    name !== null &&
    visibleTypeAlias(name, node, environment.typeAliases) !== null &&
    !isInsideTypeAliasDeclaration(node)
  )
}

const DICTIONARY_REFERENCE_NAMES = new Set([
  ...TRANSPARENT_WRAPPERS,
  "Omit",
  "Pick",
  "Record",
])

const UNSAFE_VALUE_HINT =
  /\b(?:unknown|any|object|never)\b|\{\s*(?:(?:\/\*[\s\S]*?\*\/|\/\/[^\r\n\u2028\u2029]*(?:\r\n|[\r\n\u2028\u2029]))\s*)*\}/u

function isInsideTypeParameterConstraint(node: ESTree.Node): boolean {
  let child: ESTree.Node = node

  while (child.parent !== null && child.parent.type !== "Program") {
    if (
      child.parent.type === "TSTypeParameter" &&
      child.parent.constraint === child
    )
      return true
    child = child.parent
  }

  return false
}

function hasUnsafeDictionaryAncestor(
  node: ESTree.Node,
  environment: TypeEnvironment,
): boolean {
  let current: ESTree.Node | null = node.parent

  while (current !== null && current.type !== "Program") {
    if (
      isTypeNode(current) &&
      classifyUnsafeDictionary(current, environment) !== null
    )
      return true
    current = current.parent
  }

  return false
}

/** Disallow object-dictionary contracts whose direct value type is an unsafe escape hatch. */
export const noUnsafeDictionaryTypeRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow object-dictionary contracts whose direct value type is unknown, any, object, {}, or a union/alias containing one of those escape hatches.",
    },
    messages: {
      unsafeDictionary:
        "This dictionary's {{value}} value type gives callers no concrete value contract. Use an owner/schema-derived value type; parse external payloads before insertion.",
    },
  },
  createOnce(context) {
    let environment: TypeEnvironment | null = null
    let fileMayHaveTypeAlias = false

    const getEnvironment = (): TypeEnvironment => {
      environment ??= createTypeEnvironment(
        context.sourceCode.ast,
        context.sourceCode.visitorKeys,
        context.sourceCode.text,
      )

      return environment
    }

    const report = (node: ESTree.Node, value: string) => {
      context.report({ node, messageId: "unsafeDictionary", data: { value } })
    }

    const reportIfUnsafe = (node: ESTree.TSType) => {
      if (node.type === "TSTypeReference") {
        const name = typeReferenceName(node)

        if (name === null) return

        if (!DICTIONARY_REFERENCE_NAMES.has(name)) {
          if (
            !fileMayHaveTypeAlias ||
            !getEnvironment().typeAliases.aliasNames.has(name)
          ) {
            return
          }
        }
      } else if (
        node.type === "TSTypeLiteral" &&
        !node.members.some((member) => member.type === "TSIndexSignature")
      ) {
        return
      }

      const currentEnvironment = getEnvironment()
      const unsafe = classifyUnsafeDictionary(node, currentEnvironment)

      if (
        unsafe === null ||
        isInsideTypeParameterConstraint(node) ||
        isPlainAliasConsumerUse(node, currentEnvironment) ||
        hasUnsafeDictionaryAncestor(node, currentEnvironment)
      ) {
        return
      }

      report(node, unsafe.unsafeValue)
    }

    return {
      before() {
        environment = null
        const text = context.sourceCode.text

        if (
          !(
            (text.includes("[") || text.includes("Record")) &&
            UNSAFE_VALUE_HINT.test(text)
          ) &&
          !hasAsciiEscape(text)
        ) {
          return false
        }

        fileMayHaveTypeAlias = mayHaveTypeAliasDeclaration(text)

        return true
      },
      after() {
        environment = null
      },
      TSTypeReference: reportIfUnsafe,
      TSTypeLiteral: reportIfUnsafe,
      TSMappedType: reportIfUnsafe,
      TSIndexSignature(node) {
        if (
          node.typeAnnotation === null ||
          node.parent.type === "TSTypeLiteral"
        )
          return

        const unsafe = classifyUnsafeDictionaryValue(
          node.typeAnnotation.typeAnnotation,
          getEnvironment(),
        )

        if (unsafe !== null) report(node, unsafe.unsafeValue)
      },
    }
  },
})
