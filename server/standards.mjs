// Rules that every project can read: coding, marketing, SEO and whatever else someone wants to hold on to.
import { cleanTags, line, load, newId, save } from './store.mjs'
import { SPACES } from './home.mjs'
import { readFiles, sortFiles } from './reading.mjs'

export const STANDARD_KINDS = ['Coding', 'Marketing', 'SEO', 'Writing', 'Accessibility', 'Other']
const TYPES = ['.md', '.html', '.txt', '.doc', '.docx']

export const getStandards = () => load('standards', [])
/** Without a side, Work or Personal, it is for both. */
export const onSide = (space) => (item) => !item.space || item.space === space

const plain = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

function clean(input, standards) {
  const rule = line(input.rule, 300)
  if (!rule) throw new Error('Write the rule first.')
  const kind = line(input.kind, 40) || 'Other'
  // "seo" and "SEO" are one kind.
  const known = [...STANDARD_KINDS, ...standards.map((item) => item.kind)].find((item) => item.toLowerCase() === kind.toLowerCase())
  return { rule, why: line(input.why, 1000), kind: known ?? kind, tags: cleanTags(input.tags), readBy: line(input.readBy, 40), from: line(input.from, 120), space: SPACES.includes(input.space) ? input.space : '' }
}

export function addStandards(rows) {
  const standards = getStandards()
  const added = (Array.isArray(rows) ? rows : []).map((row) => ({ id: newId(), ...clean(row, standards) }))
  if (!added.length) throw new Error('Choose at least one standard.')
  save('standards', [...added, ...standards])
  return { added: added.length }
}

export function changeStandard(id, input) {
  const standards = getStandards()
  if (!standards.some((item) => item.id === id)) throw new Error('That standard is no longer there.')
  save('standards', standards.map((item) => (item.id === id ? { id, ...clean({ ...item, ...input }, standards) } : item)))
}

export const removeStandard = (id) => save('standards', getStandards().filter((item) => item.id !== id))

const text = { type: 'string' }
const SCHEMA = {
  type: 'object',
  properties: {
    rows: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          rule: { ...text, description: 'The rule as one short, plain sentence.' },
          why: { ...text, description: 'The reason or how to do it, in one sentence, if the file says so. Otherwise empty.' },
          kind: { ...text, description: `One of ${STANDARD_KINDS.join(', ')}, or a short new kind if none of them fits.` },
          tags: { type: 'array', items: text, description: 'One to three short tags, such as the language, the framework or the place it is for.' },
          file: { ...text, description: 'The exact name of the file it came from.' },
          sure: { type: 'boolean', description: 'False if you are not sure that this is a rule, or which kind it is.' },
          have: { type: 'boolean', description: 'True if the person already has a standard that says the same.' },
        },
        required: ['rule', 'kind', 'tags', 'file', 'sure', 'have'],
      },
    },
  },
  required: ['rows'],
}

// Nothing is kept here: the person looks through the rows first.
export async function readStandards(files, space) {
  const texts = await readFiles(files, TYPES)
  const standards = getStandards().filter(onSide(space))
  const { rows } = await sortFiles(
    texts,
    `Split these files into separate standards: rules that someone wants their work to follow.
- One row for each rule. Split a sentence that holds two rules. Leave out introductions, examples and anything that is not a rule.
- Keep the meaning exactly. Do not add rules of your own.
- Standards the person already has:\n${standards.map((item) => `  - ${item.rule}`).join('\n') || '  - none'}`,
    SCHEMA,
    space,
  )
  const have = new Set(standards.map((item) => plain(item.rule)))
  return {
    rows: rows.filter((row) => line(row.rule, 300)).map((row) => ({
      ...clean({ ...row, from: texts.find(({ name }) => name === row.file)?.name ?? texts[0].name, space }, standards),
      sure: row.sure !== false,
      have: Boolean(row.have) || have.has(plain(row.rule)),
    })),
  }
}

export const standardsFor = (project) =>
  getStandards().filter(onSide(project.space)).filter((item) => (!item.readBy || project.tags.includes(item.readBy)) && !project.standardsOff?.includes(item.kind))

export const standardsText = (standards) =>
  [...Map.groupBy(standards, (item) => item.kind)]
    .map(([kind, items]) => `## ${kind}\n${items.map((item) => `- ${item.rule}${item.tags.length ? ` [${item.tags.join(', ')}]` : ''}${item.why ? ` ${item.why}` : ''}`).join('\n')}`)
    .join('\n')
