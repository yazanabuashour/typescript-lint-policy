import { defineRule } from "@oxlint/plugins";
import { hasAsciiEscape } from "../shared/ast.js";
import { isGlobalReflectMethodCall } from "../shared/reflect-method.js";
/** Ban Reflect.apply, which bypasses ordinary typed function calls. */
export const noReflectApplyRule = defineRule({
    meta: {
        type: "problem",
        docs: {
            description: "Disallow Reflect.apply; call typed functions directly or model dynamic dispatch behind an interface.",
        },
        messages: {
            reflectApply: "Replace `Reflect.apply` with a typed function call. Model dynamic dispatch behind a named interface.",
        },
    },
    createOnce(context) {
        return {
            before() {
                const text = context.sourceCode.text;
                return text.includes("Reflect") || hasAsciiEscape(text);
            },
            CallExpression(node) {
                if (node.callee.type === "Super" ||
                    node.callee.type === "V8IntrinsicExpression")
                    return;
                if (isGlobalReflectMethodCall(context.sourceCode, node.callee, "apply")) {
                    context.report({ node, messageId: "reflectApply" });
                }
            },
        };
    },
});
