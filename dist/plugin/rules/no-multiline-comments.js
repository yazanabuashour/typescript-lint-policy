import { defineRule } from "@oxlint/plugins";
const legalNotice = /(?:^|\n)[\t ]*(?:\*[\t ]*)?(?:@license\b|@preserve\b|Copyright\b|SPDX-(?:License-Identifier|FileCopyrightText):)/iu;
const toolDirective = /^(?:(?:oxlint|eslint)-(?:disable|enable)(?:-next-line|-line)?\b|@ts-(?:check|nocheck|ignore|expect-error)\b|(?:prettier|oxfmt)-ignore\b|(?:istanbul|c8|v8) ignore\b|[#@] source(?:Mapping)?URL=|<reference\s|@jsx(?:ImportSource|Runtime)?\s)/u;
function isToolDirective(comment) {
    return toolDirective.test(comment.value.replaceAll(/^[\t ]*\*[\t ]?/gmu, "").trim());
}
function isWhitespaceOnly(text, start, end) {
    for (let index = start; index < end; index += 1) {
        const code = text.charCodeAt(index);
        if (code === 32 ||
            code === 9 ||
            code === 10 ||
            code === 13 ||
            code === 11 ||
            code === 12)
            continue;
        if (code <= 127)
            return false;
        return text.slice(index, end).trim().length === 0;
    }
    return true;
}
function lastCommentBefore(comments, text, targetStart) {
    let low = 0;
    let high = comments.length;
    while (low < high) {
        const mid = (low + high) >>> 1;
        const comment = comments[mid];
        if (comment !== undefined && comment.end <= targetStart)
            low = mid + 1;
        else
            high = mid;
    }
    const candidate = comments[low - 1];
    if (candidate === undefined ||
        !isWhitespaceOnly(text, candidate.end, targetStart)) {
        return null;
    }
    return candidate;
}
function exportedDocs(sourceCode, comments) {
    const docs = new Set();
    const text = sourceCode.text;
    const addDoc = (node) => {
        const anchor = ("decorators" in node && node.decorators?.[0]) || node;
        const comment = lastCommentBefore(comments, text, anchor.start);
        if (comment?.type === "Block" && text.startsWith("/**", comment.start)) {
            docs.add(comment);
        }
    };
    const addExport = (statement) => {
        if (statement.type !== "ExportNamedDeclaration" &&
            statement.type !== "ExportDefaultDeclaration")
            return;
        const declaration = statement.declaration;
        if (!declaration ||
            (!declaration.type.endsWith("Declaration") &&
                declaration.type !== "TSDeclareFunction"))
            return;
        addDoc(statement);
        addDoc(declaration);
        if (declaration.type === "ClassDeclaration") {
            for (const member of declaration.body.body) {
                if (member.type === "StaticBlock" ||
                    (member.type !== "TSIndexSignature" &&
                        (member.accessibility === "private" ||
                            member.key.type === "PrivateIdentifier")))
                    continue;
                addDoc(member);
            }
        }
        else if (declaration.type === "TSInterfaceDeclaration") {
            for (const member of declaration.body.body)
                addDoc(member);
        }
        else if (declaration.type === "TSTypeAliasDeclaration" &&
            declaration.typeAnnotation.type === "TSTypeLiteral") {
            for (const member of declaration.typeAnnotation.members)
                addDoc(member);
        }
        else if (declaration.type === "TSEnumDeclaration") {
            for (const member of declaration.body.members)
                addDoc(member);
        }
        else if (declaration.type === "TSModuleDeclaration" &&
            declaration.body?.type === "TSModuleBlock") {
            for (const member of declaration.body.body)
                addExport(member);
        }
    };
    for (const statement of sourceCode.ast.body)
        addExport(statement);
    return docs;
}
const ADJACENT_LINE_COMMENT = /\/\/[^\r\n\u2028\u2029]*(?:\r\n|[\r\n\u2028\u2029])[^\S\r\n\u2028\u2029]*\/\//u;
function hasLineBreak(text) {
    return (text.includes("\n") ||
        text.includes("\r") ||
        text.includes("\u2028") ||
        text.includes("\u2029"));
}
function hasMultilineBlockCommentText(text) {
    let cursor = text.indexOf("/*");
    while (cursor !== -1) {
        const close = text.indexOf("*/", cursor + 2);
        if (close === -1)
            return true;
        for (let index = cursor + 2; index < close; index += 1) {
            const code = text.charCodeAt(index);
            if (code === 10 || code === 13 || code === 0x2028 || code === 0x2029) {
                return true;
            }
        }
        cursor = text.indexOf("/*", close + 1);
    }
    return false;
}
function mayHaveMultilineComment(text) {
    if (hasMultilineBlockCommentText(text))
        return true;
    return text.includes("//") && ADJACENT_LINE_COMMENT.test(text);
}
function isSingleLineGap(text, previousEnd, nextStart) {
    let newlines = 0;
    for (let index = previousEnd; index < nextStart; index += 1) {
        const code = text.charCodeAt(index);
        if (code === 10 || code === 13 || code === 0x2028 || code === 0x2029) {
            if (code === 13 &&
                index + 1 < nextStart &&
                text.charCodeAt(index + 1) === 10) {
                index += 1;
            }
            newlines += 1;
            if (newlines > 1)
                return false;
            continue;
        }
        if (code === 32 || code === 9 || code === 11 || code === 12)
            continue;
        if (code <= 127 || text[index]?.trim().length !== 0)
            return false;
    }
    return newlines === 1;
}
/** Limit prose to one physical line; preserve public API docs, tool directives, and legal notices. */
export const noMultilineCommentsRule = defineRule({
    meta: {
        type: "suggestion",
        docs: {
            description: "Keep ordinary comments on one physical line; reserve longer comments for directly exported API documentation.",
        },
        messages: {
            multiline: "Keep this comment to one physical line. Longer documentation belongs on a directly exported declaration or its public members; history belongs in commits or pull requests.",
        },
        schema: [],
    },
    createOnce(context) {
        return {
            before() {
                return mayHaveMultilineComment(context.sourceCode.text);
            },
            "Program:exit"() {
                const sourceCode = context.sourceCode;
                const comments = sourceCode.getAllComments();
                if (comments.length === 0)
                    return;
                const text = sourceCode.text;
                let docs = null;
                const isExportedDoc = (comment) => {
                    if (!comment.value.startsWith("*"))
                        return false;
                    docs ??= exportedDocs(sourceCode, comments);
                    return docs.has(comment);
                };
                for (let index = 0; index < comments.length; index += 1) {
                    const first = comments[index];
                    if (!first || first.type === "Shebang")
                        continue;
                    if (first.type === "Block") {
                        if (!hasLineBreak(first.value))
                            continue;
                        if (legalNotice.test(first.value) ||
                            isToolDirective(first) ||
                            isExportedDoc(first))
                            continue;
                        context.report({
                            loc: first.loc,
                            messageId: "multiline",
                        });
                        continue;
                    }
                    const second = comments[index + 1];
                    if (!second ||
                        second.type !== "Line" ||
                        !isSingleLineGap(text, first.end, second.start) ||
                        isToolDirective(first) ||
                        isToolDirective(second)) {
                        continue;
                    }
                    let last = second;
                    let isLegalNotice = legalNotice.test(first.value) || legalNotice.test(second.value);
                    index += 1;
                    while (true) {
                        const next = comments[index + 1];
                        if (!next ||
                            next.type !== "Line" ||
                            !isSingleLineGap(text, last.end, next.start) ||
                            isToolDirective(next))
                            break;
                        last = next;
                        isLegalNotice ||= legalNotice.test(next.value);
                        index += 1;
                    }
                    if (isLegalNotice)
                        continue;
                    context.report({
                        loc: { start: first.loc.start, end: last.loc.end },
                        messageId: "multiline",
                    });
                }
            },
        };
    },
});
