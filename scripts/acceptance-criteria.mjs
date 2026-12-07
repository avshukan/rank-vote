// The lifecycle check of docs/acceptance-criteria.md: the file holds the
// criteria of open backlog items only, and the pull request that moves an item
// to `Done` or `Cancelled` removes its section (docs/07-process.md, Acceptance
// criteria lifecycle). `pnpm test` runs it on the live file.
//
// An item section is a `##` heading that starts with the item's ID, in either
// form: `## ID-8 Add IRV counting` or the older `## #32 Automate offsite
// backups`. Any other `##` heading must be one of KNOWN_SECTIONS, so a section
// the check cannot classify is reported instead of skipped.
//
// The check reads lines, not Markdown: every line that opens a `##` heading
// counts, even inside fenced code or an HTML comment. A parser that misjudged
// where a code block ends would hide every section after it; reading lines
// leaves nothing to misjudge. A code example that needs such a line indents it
// by four spaces.
//
// Sections are written as `##` lines only. Other forms of a level-2 heading, a
// line of text over `---` (setext) or an HTML `<h2>`, are not used in this file
// and the check does not look for them: catching them needs a Markdown parser,
// and the owner chose no dependency for that (docs/06-decisions.md, Acceptance
// criteria lifecycle).

import { BACKLOG_PATH, parseBacklog } from './backlog-promotion.mjs';

export const CRITERIA_PATH = 'docs/acceptance-criteria.md';

// The `##` sections of the criteria file that belong to no backlog item.
export const KNOWN_SECTIONS = ['Post-MVP (documented, not required now)'];

// A CommonMark ATX heading of level 2: up to three spaces, `##`, then a space,
// a tab or the end of the line. A closing run of `#` is not part of the title.
const H2 = /^ {0,3}##(?=[ \t]|$)/;
const CLOSING = /(?:^|[ \t])#+[ \t]*$/;
const ITEM_ID = /^(?:ID-|#)(\d+)(?:\s|$)/;
const LIFECYCLE = '`docs/07-process.md`, Acceptance criteria lifecycle';

// Every line that opens a `##` heading, with its 1-based line number, its title
// and the item ID the title starts with, or `null` for a title that names none.
export function criteriaSections(text) {
  const sections = [];
  text.split(/\r?\n/).forEach((line, index) => {
    const opening = H2.exec(line);
    if (!opening) return;
    const heading = line.slice(opening[0].length).replace(CLOSING, '').trim();
    const match = ITEM_ID.exec(heading);
    sections.push({ line: index + 1, heading, id: match ? match[1] : null });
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
          `${at}: \`${`## ${heading}`.trim()}\` is neither an item section (\`## ID-N Title\`) nor a ` +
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
