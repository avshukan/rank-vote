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
// leaves nothing to misjudge. A level-2 heading in another form, a line of text
// over `---` (setext) or an HTML `<h2>`, is reported rather than read: Prettier
// keeps both under `<!-- prettier-ignore -->`. A code example that needs such a
// line indents it by four spaces.

import { BACKLOG_PATH, parseBacklog } from './backlog-promotion.mjs';

export const CRITERIA_PATH = 'docs/acceptance-criteria.md';

// The `##` sections of the criteria file that belong to no backlog item.
export const KNOWN_SECTIONS = ['Post-MVP (documented, not required now)'];

// A CommonMark ATX heading of level 2: up to three spaces, `##`, then a space,
// a tab or the end of the line. A closing run of `#` is not part of the title.
const H2 = /^ {0,3}##(?=[ \t]|$)/;
const CLOSING = /(?:^|[ \t])#+[ \t]*$/;
const ITEM_ID = /^(?:ID-|#)(\d+)(?:\s|$)/;
// The other forms of a level-2 heading: a setext underline of `-` right under a
// line of text, and an HTML `<h2>` tag.
const SETEXT_UNDERLINE = /^ {0,3}-+[ \t]*$/;
const HTML_H2 = /^ {0,3}<h2(?=[\s>/]|$)/i;
const LIFECYCLE = '`docs/07-process.md`, Acceptance criteria lifecycle';

// Every level-2 heading, with its 1-based line number, its title, the item ID
// the title starts with (`null` if it names none) and its form: `atx` for a
// `##` line, `setext` or `html` for the forms the check does not read.
export function criteriaSections(text) {
  const sections = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    const opening = H2.exec(line);
    const above = lines[index - 1] ?? '';
    if (opening) {
      const heading = line.slice(opening[0].length).replace(CLOSING, '').trim();
      const match = ITEM_ID.exec(heading);
      sections.push({ line: index + 1, heading, id: match ? match[1] : null, form: 'atx' });
    } else if (SETEXT_UNDERLINE.test(line) && above.trim() && !H2.test(above)) {
      sections.push({ line: index, heading: above.trim(), id: null, form: 'setext' });
    } else if (HTML_H2.test(line)) {
      sections.push({ line: index + 1, heading: line.trim(), id: null, form: 'html' });
    }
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
  for (const { line, heading, id, form } of criteriaSections(criteriaText)) {
    const at = `${CRITERIA_PATH} line ${line}`;
    if (form === 'setext') {
      problems.push(
        `${at}: \`${heading}\` over \`---\` is a level-2 heading this check does not read. ` +
          `Write it as \`## ${heading}\`, or leave a blank line before \`---\``,
      );
      continue;
    }
    if (form === 'html') {
      problems.push(
        `${at}: \`${heading}\` is a level-2 heading this check does not read. Write it as ` +
          '`## Title`',
      );
      continue;
    }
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
