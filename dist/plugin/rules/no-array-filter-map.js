import { defineRule } from "@oxlint/plugins";
import { isKnownArrayExpression, matchArrayMethod, } from "../shared/array-method.js";
import { hasAsciiEscape, unwrapExpression } from "../shared/ast.js";
const PIPELINE_METHODS = new Set(["filter", "map"]);
const FILTER_ONLY = new Set(["filter"]);
const MAP_ONLY = new Set(["map"]);
/** Reject eager array filter/map pipelines; lazy iterator helpers remain allowed. */
export const noArrayFilterMapRule = defineRule({
    meta: {
        type: "suggestion",
        docs: {
            description: "Disallow adjacent array filter/map passes in favor of lazy iterator helpers or a single transformation.",
        },
        messages: {
            arrayFilterMap: "Avoid consecutive array `{{first}}` and `{{second}}` passes. Prefer `.values().{{first}}(...).{{second}}(...).toArray()` where iterator helpers are supported, or a single `flatMap`/mutating reducer. Preserve callback ordering, indexes, and filtering semantics.",
        },
    },
    createOnce(context) {
        return {
            before() {
                const text = context.sourceCode.text;
                return ((text.includes("filter") && text.includes("map")) ||
                    hasAsciiEscape(text));
            },
            CallExpression(node) {
                const outer = matchArrayMethod(node.callee, PIPELINE_METHODS);
                if (outer === null)
                    return;
                const innerCall = unwrapExpression(outer.object);
                if (innerCall.type !== "CallExpression")
                    return;
                const inner = matchArrayMethod(innerCall.callee, outer.name === "map" ? FILTER_ONLY : MAP_ONLY);
                if (inner === null)
                    return;
                if (!isKnownArrayExpression(context.sourceCode, inner.object))
                    return;
                context.report({
                    node,
                    messageId: "arrayFilterMap",
                    data: { first: inner.name, second: outer.name },
                });
            },
        };
    },
});
