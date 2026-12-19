import { defineRule } from "@oxlint/plugins";
import { createTypeEnvironment, } from "../shared/type-environment.js";
import { classifyWideningTarget, } from "../shared/widening-target.js";
import { enclosingFunction, hasKnownEvidence, unwrapExpression, variableDeclarator, } from "../shared/known-evidence.js";
import { functionOwnerName, isCandidatePredicateCall, isLocalCallableExpression, knownPredicateArgument, registerUnknownTypePredicate, sourceKeyName, } from "../shared/widening-predicate.js";
import { resolveVariable } from "../shared/scope.js";
import { mayHaveTypeAliasDeclaration } from "../shared/type-bindings.js";
const UNKNOWN_PREDICATE_HINT = /\b(?:is|asserts)\b/u;
function reportFlow(context, expression, destination, subject) {
    if (destination === null)
        return;
    if (destination.kind === "open dictionary" ||
        destination.kind === "generic container") {
        const unwrapped = unwrapExpression(expression);
        if (unwrapped.type === "ObjectExpression" &&
            unwrapped.properties.length === 0)
            return;
    }
    if (!hasKnownEvidence(context.sourceCode, expression))
        return;
    context.report({
        node: expression,
        messageId: "widening",
        data: { subject, target: destination.kind },
    });
}
function createWideningState() {
    return {
        environment: null,
        fileMayHaveTypeAlias: false,
        fileMayHaveUnknownPredicate: false,
        hasInlinePredicate: false,
        widenedVariableNames: new Set(),
        unknownPredicateNames: new Set(),
        candidateAssignments: [],
        candidateCalls: [],
    };
}
function resetWideningState(state) {
    state.environment = null;
    state.fileMayHaveTypeAlias = false;
    state.fileMayHaveUnknownPredicate = false;
    state.hasInlinePredicate = false;
    state.widenedVariableNames.clear();
    state.unknownPredicateNames.clear();
    state.candidateAssignments.length = 0;
    state.candidateCalls.length = 0;
}
function reportDeferredFlows(context, state, getEnvironment, classifyTarget) {
    if (state.widenedVariableNames.size > 0 &&
        state.candidateAssignments.length > 0) {
        for (const node of state.candidateAssignments) {
            if (node.left.type !== "Identifier" ||
                !state.widenedVariableNames.has(node.left.name))
                continue;
            const variable = resolveVariable(context.sourceCode, node.left);
            if (variable === null)
                continue;
            const declarator = variableDeclarator(variable);
            if (declarator === null ||
                declarator.id.type !== "Identifier" ||
                declarator.id.typeAnnotation == null)
                continue;
            reportFlow(context, node.right, classifyTarget(declarator.id.typeAnnotation.typeAnnotation), `binding \`${declarator.id.name}\``);
        }
    }
    if ((state.hasInlinePredicate || state.unknownPredicateNames.size > 0) &&
        state.candidateCalls.length > 0) {
        const environment = getEnvironment();
        for (const node of state.candidateCalls) {
            if (!isCandidatePredicateCall(node, state.unknownPredicateNames, state.hasInlinePredicate))
                continue;
            const flow = knownPredicateArgument(context.sourceCode, node, environment);
            if (flow === null)
                continue;
            context.report({
                node: flow.argument,
                messageId: "widening",
                data: {
                    subject: `argument for parameter \`${flow.parameter}\` of \`${functionOwnerName(context.sourceCode, flow.owner)}\``,
                    target: "unknown",
                },
            });
        }
    }
}
function reportPropertyNode(context, node, classifyTarget) {
    if (node.value === null || node.typeAnnotation == null)
        return;
    reportFlow(context, node.value, classifyTarget(node.typeAnnotation.typeAnnotation), `property \`${sourceKeyName(context.sourceCode, node.key)}\``);
}
function reportAssertionNode(context, node, classifyTarget) {
    if (node.parent?.type === "TSAsExpression" ||
        node.parent?.type === "TSTypeAssertion")
        return;
    reportFlow(context, node.expression, classifyTarget(node.typeAnnotation), "assertion");
}
function reportReturnNode(context, expression, owner, classifyTarget) {
    if (owner.returnType == null)
        return;
    reportFlow(context, expression, classifyTarget(owner.returnType.typeAnnotation), `return value of \`${functionOwnerName(context.sourceCode, owner)}\``);
}
/** Detect sound syntactic cases where a known value is explicitly widened and loses evidence. */
export const noKnownValueWideningRule = defineRule({
    meta: {
        type: "problem",
        docs: {
            description: "Disallow syntactically established values from flowing into explicitly broad or anonymous target types that discard useful evidence.",
        },
        messages: {
            widening: "The explicit {{target}} type on {{subject}} discards known type evidence. Keep inference, validate with `satisfies`, or use a named owner contract.",
        },
    },
    createOnce(context) {
        const state = createWideningState();
        const getEnvironment = () => {
            state.environment ??= createTypeEnvironment(context.sourceCode.ast, context.sourceCode.visitorKeys, context.sourceCode.text);
            return state.environment;
        };
        const classifyTarget = (type) => classifyWideningTarget(type, getEnvironment, state.fileMayHaveTypeAlias);
        const reportProperty = (node) => reportPropertyNode(context, node, classifyTarget);
        const reportAssertion = (node) => reportAssertionNode(context, node, classifyTarget);
        return {
            before() {
                resetWideningState(state);
                const text = context.sourceCode.text;
                state.fileMayHaveTypeAlias = mayHaveTypeAliasDeclaration(text);
                state.fileMayHaveUnknownPredicate =
                    text.includes("unknown") && UNKNOWN_PREDICATE_HINT.test(text);
            },
            after() {
                resetWideningState(state);
            },
            TSTypePredicate(node) {
                if (!state.fileMayHaveUnknownPredicate)
                    return;
                state.hasInlinePredicate ||= registerUnknownTypePredicate(node, context.sourceCode, state.unknownPredicateNames);
            },
            VariableDeclarator(node) {
                if (node.id.type !== "Identifier" || node.id.typeAnnotation == null)
                    return;
                const destination = classifyTarget(node.id.typeAnnotation.typeAnnotation);
                if (destination === null)
                    return;
                state.widenedVariableNames.add(node.id.name);
                if (node.init !== null) {
                    reportFlow(context, node.init, destination, `binding \`${node.id.name}\``);
                }
            },
            PropertyDefinition: reportProperty,
            AccessorProperty: reportProperty,
            AssignmentExpression(node) {
                if (node.operator === "=" && node.left.type === "Identifier") {
                    state.candidateAssignments.push(node);
                }
            },
            CallExpression(node) {
                if (state.fileMayHaveUnknownPredicate &&
                    node.arguments.length > 0 &&
                    isLocalCallableExpression(node.callee)) {
                    state.candidateCalls.push(node);
                }
            },
            ReturnStatement(node) {
                if (node.argument === null)
                    return;
                const owner = enclosingFunction(node);
                if (owner !== null) {
                    reportReturnNode(context, node.argument, owner, classifyTarget);
                }
            },
            ArrowFunctionExpression(node) {
                if (node.body.type !== "BlockStatement") {
                    reportReturnNode(context, node.body, node, classifyTarget);
                }
            },
            TSAsExpression: reportAssertion,
            TSTypeAssertion: reportAssertion,
            "Program:exit"() {
                reportDeferredFlows(context, state, getEnvironment, classifyTarget);
            },
        };
    },
});
