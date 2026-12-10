import { definePlugin, defineRule } from 'vite-plus/lint/plugins';

const oneFieldPerLine = defineRule({
  meta: {
    type: 'layout',
    fixable: 'whitespace',
    messages: { newline: 'Start each roster entry, field, and closing bracket or brace on its own line.' },
  },
  create(context) {
    const source = context.sourceCode;
    /** @param {import('vite-plus/lint/plugins').Token | null} node @param {string} indent */
    function newlineBefore(node, indent) {
      if (!node) return;
      const previous = source.getTokenBefore(node, { includeComments: true });
      if (!previous || previous.loc.end.line !== node.loc.start.line) return;
      context.report({
        node,
        messageId: 'newline',
        fix: fixer => fixer.replaceTextRange([previous.range[1], node.range[0]], `\n${indent}`),
      });
    }
    return {
      VariableDeclarator({ id, init: array }) {
        if (id.type !== 'Identifier' || id.name !== 'people' || array?.type !== 'ArrayExpression') return;
        const indent = source.lines[array.loc.start.line - 1]?.match(/^\s*/)?.[0] ?? '';
        for (const entry of array.elements) {
          if (entry?.type !== 'ObjectExpression') continue;
          newlineBefore(source.getFirstToken(entry), `${indent}  `);
          for (const field of entry.properties) newlineBefore(source.getFirstToken(field), `${indent}    `);
          newlineBefore(source.getLastToken(entry), `${indent}  `);
        }
        if (array.elements.length) newlineBefore(source.getLastToken(array), indent);
      },
    };
  },
});

export default definePlugin({ meta: { name: 'roster' }, rules: { 'one-field-per-line': oneFieldPerLine } });
