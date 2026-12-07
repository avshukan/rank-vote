// The lifecycle check of docs/acceptance-criteria.md: the file holds the
// criteria of open backlog items only, and the pull request that moves an item
// to `Done` or `Cancelled` removes its section (docs/07-process.md, Acceptance
// criteria lifecycle). `pnpm test` runs it on the live file.
//
// An item section is a `##` heading that starts with the item's ID, in either
// form: `## ID-8 Add IRV counting` or the older `## #32 Automate offsite
// backups`. Any other `##` heading must be one of KNOWN_SECTIONS, so a section
// the check cannot classify is reported instead of skipped.

import { BACKLOG_PATH, parseBacklog } from './backlog-promotion.mjs';

export const CRITERIA_PATH = 'docs/acceptance-criteria.md';

// The `##` sections of the criteria file that belong to no backlog item.
export const KNOWN_SECTIONS = ['Post-MVP (documented, not required now)'];

const ITEM_HEADING = /^## (?:ID-|#)(\d+)(?:\s|$)/;
const LIFECYCLE = '`docs/07-process.md`, Acceptance criteria lifecycle';

// Every `##` heading outside fenced code, with its 1-based line and the item ID
// it names, or `null` for a heading that names none.
export function criteriaSections(text) {
  const sections = [];
  let fenced = false;
  text.split('\n').forEach((line, index) => {
    if (line.trimStart().startsWith('```')) fenced = !fenced;
    if (fenced || !line.startsWith('## ')) return;
    const match = ITEM_HEADING.exec(line);
    sections.push({ line: index + 1, heading: line.slice(3), id: match ? match[1] : null });
  });
  return sections;
}

export function lintCriteria(criteriaText, backlogText) {
  const backlog = parseBacklog(backlogText);
  const tableOf = new Map();
  for (const table of [backlog.todo, backlog.done, backlog.cancelled]) {
    for (const row of table.rows) tableOf.set(String(Number(row.cells[0])), table.name);
  }

  const problems = [];
  for (const { line, heading, id } of criteriaSections(criteriaText)) {
    const at = `${CRITERIA_PATH} line ${line}`;
    if (id === null) {
      if (!KNOWN_SECTIONS.includes(heading)) {
        problems.push(
          `${at}: \`## ${heading}\` is neither an item section (\`## ID-N Title\`) nor a ` +
            'known section. Start the heading with the item ID, or add it to `KNOWN_SECTIONS` ' +
            'in `scripts/acceptance-criteria.mjs`',
        );
      }
      continue;
    }
    const itemId = String(Number(id));
    const table = tableOf.get(itemId);
    if (table === undefined) {
      problems.push(
        `${at}: ID-${itemId} is not in ${BACKLOG_PATH}. Correct the ID in the heading, ` +
          'or remove the section',
      );
    } else if (table !== 'Todo') {
      problems.push(
        `${at}: ID-${itemId} is in \`${table}\`, so its criteria section goes. Move what ` +
          'still constrains later changes to the canonical docs and its regression checks ' +
          `to tests, then remove the section (${LIFECYCLE})`,
      );
    }
  }
  return problems;
}
