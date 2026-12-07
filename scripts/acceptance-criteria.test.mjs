import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { BACKLOG_PATH } from './backlog-promotion.mjs';
import {
  CRITERIA_PATH,
  KNOWN_SECTIONS,
  criteriaSections,
  lintCriteria,
} from './acceptance-criteria.mjs';

const repositoryRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (path) => readFileSync(join(repositoryRoot, path), 'utf8');
// The fixture backlog: Todo 4, 9, 2, 7, 8, 10; Done 1, 6, 3; Cancelled 5.
const fixtureBacklog = read('scripts/fixtures/backlog.md');

// A criteria file in the live layout: a title, then one block per `##` section.
function criteria(...headings) {
  const blocks = headings.map((heading) => [heading, '', '- [ ] A criterion', '', '---', '']);
  return ['# Acceptance Criteria', '', 'Agreed scope per open item.', '', ...blocks.flat()].join(
    '\n',
  );
}

const lineOf = (text, heading) => text.split('\n').indexOf(heading) + 1;
const POST_MVP = `## ${KNOWN_SECTIONS[0]}`;

test('open items in either heading form and the known sections pass', () => {
  const text = criteria('## ID-4 Fixture item 4', '## #9 Fixture item 9', '## ID-10', POST_MVP);
  assert.deepEqual(lintCriteria(text, fixtureBacklog), []);
});

test('a section of a Done item fails, naming the ID and the fix', () => {
  const text = criteria('## ID-4 Fixture item 4', '## ID-1 Fixture item 1', POST_MVP);
  assert.deepEqual(lintCriteria(text, fixtureBacklog), [
    `${CRITERIA_PATH} line ${lineOf(text, '## ID-1 Fixture item 1')}: ID-1 is in \`Done\`, so ` +
      'its criteria section goes. Move what still constrains later changes to the canonical ' +
      'docs and its regression checks to tests, then remove the section ' +
      '(`docs/07-process.md`, Acceptance criteria lifecycle)',
  ]);
});

test('a section of a Cancelled item fails, in the #N heading form too', () => {
  const text = criteria('## #5 Fixture item 5');
  const [problem, ...rest] = lintCriteria(text, fixtureBacklog);
  assert.deepEqual(rest, []);
  assert.match(problem, /^docs\/acceptance-criteria\.md line 5: ID-5 is in `Cancelled`/);
  assert.match(problem, /remove the section/);
});

test('a section whose ID is not in the backlog fails', () => {
  const text = criteria('## ID-99 Not a backlog item');
  assert.deepEqual(lintCriteria(text, fixtureBacklog), [
    `${CRITERIA_PATH} line 5: ID-99 is not in ${BACKLOG_PATH}. Correct the ID in the heading, ` +
      'or remove the section',
  ]);
});

test('a heading that is neither an item nor a known section is reported, not skipped', () => {
  const text = criteria('## ID-4 Fixture item 4', '## Not specified yet', '## ID-4x Typo');
  assert.deepEqual(
    lintCriteria(text, fixtureBacklog).map((problem) => problem.split(':')[0]),
    [
      `${CRITERIA_PATH} line ${lineOf(text, '## Not specified yet')}`,
      `${CRITERIA_PATH} line ${lineOf(text, '## ID-4x Typo')}`,
    ],
  );
  assert.match(
    lintCriteria(text, fixtureBacklog)[0],
    /`## Not specified yet` is neither an item section .* add it to `KNOWN_SECTIONS`/,
  );
});

test('every problem is reported, not only the first', () => {
  const text = criteria('## ID-1 Fixture item 1', '## ID-3 Fixture item 3', '## #5 Fixture item 5');
  assert.equal(lintCriteria(text, fixtureBacklog).length, 3);
});

test('subsections and lines indented by four spaces are not sections', () => {
  const text = [
    '# Acceptance Criteria',
    '',
    '## ID-4 Fixture item 4',
    '',
    '### ID-1 is mentioned in a subsection',
    '',
    '```markdown',
    '    ## ID-1 Fixture item 1',
    '```',
    '',
    POST_MVP,
  ].join('\n');
  assert.deepEqual(
    criteriaSections(text).map(({ line, id }) => [line, id]),
    [
      [3, '4'],
      [11, null],
    ],
  );
  assert.deepEqual(lintCriteria(text, fixtureBacklog), []);
});

test('no code block hides a section: every `##` line counts', () => {
  const text = [
    '# Acceptance Criteria',
    '',
    '## ID-4 Fixture item 4',
    '',
    '````text',
    '```',
    '````',
    '',
    '## ID-1 Fixture item 1',
    '',
    '<!--',
    '```',
    '-->',
    '',
    '## ID-3 Fixture item 3',
    '',
    '```text',
    '## ID-6 Fixture item 6',
    '```',
  ].join('\n');
  assert.deepEqual(
    lintCriteria(text, fixtureBacklog).map((problem) => problem.split(' is in')[0]),
    [
      `${CRITERIA_PATH} line 9: ID-1`,
      `${CRITERIA_PATH} line 15: ID-3`,
      `${CRITERIA_PATH} line 18: ID-6`,
    ],
  );
});

test('an empty `##` heading is reported', () => {
  const text = criteria('## ID-4 Fixture item 4', '##', '## ##');
  const problems = lintCriteria(text, fixtureBacklog);
  assert.equal(problems.length, 2);
  assert.match(problems[0], /: `##` is neither an item section/);
});

test('headings are read as CommonMark reads them', () => {
  const text = criteria(
    '   ## ID-1 Fixture item 1',
    '##\tID-3 Fixture item 3',
    '## ID-4 Fixture item 4 ##',
    `${POST_MVP} ##`,
    '##ID-6 is a paragraph',
    '#### ID-6 is a subsection',
  );
  assert.deepEqual(
    criteriaSections(text).map(({ heading, id }) => [heading, id]),
    [
      ['ID-1 Fixture item 1', '1'],
      ['ID-3 Fixture item 3', '3'],
      ['ID-4 Fixture item 4', '4'],
      [KNOWN_SECTIONS[0], null],
    ],
  );
});

test('a level-2 heading in another form is reported, even under prettier-ignore', () => {
  const text = [
    '# Acceptance Criteria',
    '',
    '## ID-4 Fixture item 4',
    '',
    '<!-- prettier-ignore -->',
    'ID-1 Fixture item 1',
    '---',
    '',
    '<h2>ID-3 Fixture item 3</h2>',
    '',
    'A paragraph, then a thematic break',
    '',
    '---',
    '',
    '## ID-9 A thematic break right under a heading',
    '---',
  ].join('\n');
  assert.deepEqual(lintCriteria(text, fixtureBacklog), [
    `${CRITERIA_PATH} line 6: \`ID-1 Fixture item 1\` over \`---\` is a level-2 heading this ` +
      'check does not read. Write it as `## ID-1 Fixture item 1`, or leave a blank line before ' +
      '`---`',
    `${CRITERIA_PATH} line 9: \`<h2>ID-3 Fixture item 3</h2>\` is a level-2 heading this check ` +
      'does not read. Write it as `## Title`',
  ]);
});

test('docs/acceptance-criteria.md holds the criteria of open items only', () => {
  assert.deepEqual(lintCriteria(read(CRITERIA_PATH), read(BACKLOG_PATH)), []);
});
