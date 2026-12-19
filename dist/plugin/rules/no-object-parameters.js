import { defineRule } from "@oxlint/plugins";
import { functionParameterBindingName, functionParameterTypeAnnotation, } from "../shared/function-parameters.js";
import { createTypeAliasEnvironment, resolvesToKeywordType, } from "../shared/type-alias-resolution.js";
import { mayHaveTypeAliasDeclaration } from "../shared/type-bindings.js";
/** Ban the broad object type on function inputs, including local aliases to object. */
export const noObjectParametersRule = defineRule({
    meta: {
        type: "problem",
        docs: {
            description: "Disallow object function parameters; inputs must use an owner-provided type and be parsed at their boundary.",
        },
        messages: {
            objectParameter: "Parameter `{{parameter}}` uses the broad `object` type. Accept a named owner type; parse external input at its boundary before calling this function.",
        },
    },
    createOnce(context) {
        let environment = null;
        let fileMayHaveTypeAlias = false;
        const getEnvironment = () => {
            environment ??= createTypeAliasEnvironment(context.sourceCode.ast, context.sourceCode.visitorKeys, context.sourceCode.text);
            return environment;
        };
        const checkParameters = (node) => {
            for (const parameter of node.params) {
                const annotation = functionParameterTypeAnnotation(parameter);
                if (annotation === null || annotation === undefined)
                    continue;
                if (!resolvesToKeywordType(annotation.typeAnnotation, "TSObjectKeyword", getEnvironment, fileMayHaveTypeAlias))
                    continue;
                context.report({
                    node: annotation.typeAnnotation,
                    messageId: "objectParameter",
                    data: {
                        parameter: functionParameterBindingName(parameter, context.sourceCode),
                    },
                });
            }
        };
        return {
            before() {
                environment = null;
                const text = context.sourceCode.text;
                if (!text.includes("object"))
                    return false;
                fileMayHaveTypeAlias = mayHaveTypeAliasDeclaration(text);
                return true;
            },
            after() {
                environment = null;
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
        };
    },
});
