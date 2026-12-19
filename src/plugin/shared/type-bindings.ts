import type { ESTree } from "@oxlint/plugins"
import { forEachChildNode, type VisitorKeys } from "./ast.ts"

export type TypeScope = ESTree.Node

export type TypeBinding = {
  readonly declaration: ESTree.Node
  readonly scope: TypeScope
}

const NESTED_TYPE_BINDING_KEYWORD =
  /\b(?:type|interface|enum|class|import|namespace|module)\b/gu

const TYPE_ALIAS_DECLARATION_HINT = /\btype(?:\s+[^\s{*=]|\/[/*])/u

/** Fast check proving whether a file can contain any `type Name = ...` declaration. */
export function mayHaveTypeAliasDeclaration(text: string): boolean {
  return text.includes("=") && TYPE_ALIAS_DECLARATION_HINT.test(text)
}

type BindingCollector = {
  readonly aliasNames: Set<string>
  readonly bindingsByName: Map<string, TypeBinding[]>
  readonly sourceText: string | undefined
  readonly visitorKeys: VisitorKeys
  lastSearchedStart: number
  nextKeywordOffset: number
}

function addTypeBinding(
  bindingsByName: Map<string, TypeBinding[]>,
  name: string,
  declaration: ESTree.Node,
  scope: TypeScope,
): void {
  let bindings = bindingsByName.get(name)

  if (bindings === undefined) {
    bindings = []
    bindingsByName.set(name, bindings)
  }

  bindings.push({ declaration, scope })
}

function isPureTypeSubtree(type: string): boolean {
  return (
    type === "TSTypeAnnotation" ||
    type === "TSTypeParameterDeclaration" ||
    type === "TSTypeParameterInstantiation" ||
    type === "TSInterfaceBody" ||
    type === "TSTypeLiteral" ||
    type === "TSDeclareFunction" ||
    type.endsWith("Type") ||
    type.endsWith("Keyword") ||
    type.endsWith("Signature")
  )
}

function subtreeMayContainTypeBinding(
  collector: BindingCollector,
  node: ESTree.Node,
): boolean {
  const sourceText = collector.sourceText

  if (sourceText === undefined) return true

  if (
    node.start < collector.lastSearchedStart ||
    node.start > collector.nextKeywordOffset
  ) {
    NESTED_TYPE_BINDING_KEYWORD.lastIndex = node.start
    const match = NESTED_TYPE_BINDING_KEYWORD.exec(sourceText)
    collector.lastSearchedStart = node.start
    collector.nextKeywordOffset =
      match === null ? Number.POSITIVE_INFINITY : match.index
  }

  return collector.nextKeywordOffset < node.end
}

function collectList(
  nodes: readonly ESTree.Node[],
  scope: TypeScope,
  collector: BindingCollector,
): void {
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]

    if (node !== undefined) collectNode(node, scope, collector)
  }
}

function collectNode(
  node: ESTree.Node,
  scope: TypeScope,
  collector: BindingCollector,
): void {
  const type = node.type

  if (type === "ImportDeclaration") {
    for (const specifier of node.specifiers) {
      addTypeBinding(
        collector.bindingsByName,
        specifier.local.name,
        specifier,
        scope,
      )
    }

    return
  }

  if (
    type === "TSTypeAliasDeclaration" ||
    type === "TSInterfaceDeclaration" ||
    type === "TSImportEqualsDeclaration"
  ) {
    addTypeBinding(collector.bindingsByName, node.id.name, node, scope)

    if (type === "TSTypeAliasDeclaration")
      collector.aliasNames.add(node.id.name)

    return
  }

  if (
    type === "ExportNamedDeclaration" ||
    type === "ExportDefaultDeclaration"
  ) {
    if (node.declaration !== null) {
      collectNode(node.declaration, scope, collector)
    }

    return
  }

  if (type === "TSModuleDeclaration") {
    if (node.body !== undefined) collectNode(node.body, scope, collector)

    return
  }

  if (isPureTypeSubtree(type) || !subtreeMayContainTypeBinding(collector, node))
    return

  if (
    type === "BlockStatement" ||
    type === "StaticBlock" ||
    type === "TSModuleBlock"
  ) {
    collectList(node.body, node, collector)

    return
  }

  if (
    type === "TSAsExpression" ||
    type === "TSSatisfiesExpression" ||
    type === "TSTypeAssertion" ||
    type === "TSNonNullExpression" ||
    type === "TSInstantiationExpression"
  ) {
    collectNode(node.expression, scope, collector)

    return
  }

  if (type === "TSEnumDeclaration") {
    addTypeBinding(collector.bindingsByName, node.id.name, node, scope)
  } else if (type === "ClassDeclaration" || type === "ClassExpression") {
    if (node.id !== null) {
      addTypeBinding(
        collector.bindingsByName,
        node.id.name,
        node,
        type === "ClassExpression" ? node : scope,
      )
    }

    collectList(node.decorators, scope, collector)

    if (node.superClass !== null) collectNode(node.superClass, scope, collector)
    collectNode(node.body, scope, collector)

    return
  }

  const nextScope = type === "SwitchStatement" ? node : scope

  forEachChildNode(node, collector.visitorKeys, (child) => {
    collectNode(child, nextScope, collector)
  })
}

/** Collect every lexical type declaration, import binding, and class binding in a program. */
export function collectTypeBindings(
  program: ESTree.Program,
  visitorKeys: VisitorKeys,
  bindingsByName: Map<string, TypeBinding[]>,
  aliasNames: Set<string>,
  sourceText?: string,
): void {
  const collector: BindingCollector = {
    aliasNames,
    bindingsByName,
    sourceText,
    visitorKeys,
    lastSearchedStart: 0,
    nextKeywordOffset: -1,
  }

  collectList(program.body, program, collector)
}
