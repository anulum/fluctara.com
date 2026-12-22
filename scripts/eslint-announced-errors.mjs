// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — ESLint rule: an error message or a confirmation on a page reaches a screen reader

const ERROR_VALUE = /^(?:\w+\.)*\w*error(?:\.message)?$/i;
const CONFIRMATION = /^(?:[a-z]\w*(?:Notice|Message)|notice|message)$/;
const LIVE = { role: /^(?:alert|status)$/, "aria-live": /^(?:polite|assertive)$/ };

/** Whether an element announces its changes by its role or by "aria-live". */
function announces(element) {
  return element.openingElement.attributes.some(
    ({ name, value }) => LIVE[name?.name]?.test(value?.value ?? "") ?? false,
  );
}

/**
 * Refuse a shown error or confirmation when neither its element nor one around it is a live region.
 * @type {import("eslint").Rule.RuleModule}
 */
export const announcedErrors = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      error: 'Announce the error: give its element role="alert" (WCAG 4.1.3).',
      confirmation: 'Announce the message: keep an element with aria-live="polite" around it (WCAG 4.1.3).',
    },
  },
  create(context) {
    return {
      "JSXElement > JSXExpressionContainer"(node) {
        const shown = context.sourceCode.getText(node.expression);
        const messageId = ERROR_VALUE.test(shown) ? "error" : CONFIRMATION.test(shown) ? "confirmation" : null;
        if (!messageId) return;
        const around = context.sourceCode.getAncestors(node).filter(({ type }) => type === "JSXElement");
        if (!around.some(announces)) context.report({ node, messageId });
      },
    };
  },
};
