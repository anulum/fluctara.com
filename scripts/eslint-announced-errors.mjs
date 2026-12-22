// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — ESLint rule: an error message on a page reaches a screen reader

const ERROR_VALUE = /^(?:\w+\.)*\w*error(?:\.message)?$/i;
const LIVE = { role: /^(?:alert|status)$/, "aria-live": /^(?:polite|assertive)$/ };

/** Whether an element announces its changes by its role or by "aria-live". */
function announces(element) {
  return element.openingElement.attributes.some(
    ({ name, value }) => LIVE[name?.name]?.test(value?.value ?? "") ?? false,
  );
}

/**
 * Refuse a shown error value when neither its element nor one around it is a live region.
 * @type {import("eslint").Rule.RuleModule}
 */
export const announcedErrors = {
  meta: {
    type: "problem",
    schema: [],
    messages: { silent: 'Announce the error: give its element role="alert" (WCAG 4.1.3).' },
  },
  create(context) {
    return {
      "JSXElement > JSXExpressionContainer"(node) {
        if (!ERROR_VALUE.test(context.sourceCode.getText(node.expression))) return;
        const around = context.sourceCode.getAncestors(node).filter(({ type }) => type === "JSXElement");
        if (!around.some(announces)) context.report({ node, messageId: "silent" });
      },
    };
  },
};
