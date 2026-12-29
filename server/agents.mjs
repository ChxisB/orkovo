// Agents that the person set up: who can do a step or a sub-task, what each is good at, how it works and what it knows.
import { line, load, newId, save } from './store.mjs'
import { SPACES } from './home.mjs'

// The built-in faces: a shape and a colour.
export const FACES = ['circle', 'square', 'diamond', 'hexagon'].flatMap((shape) => ['blue', 'green', 'orange', 'purple', 'pink', 'teal'].map((colour) => `${shape}-${colour}`))
/** What the name of a skill can look like. It goes into a permission rule, so nothing else gets through. */
export const SKILL_NAME = /^[\w:.-]+$/
// A small picture, as the page sends it. About 20 KB is this long as text.
const PICTURE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/
const PICTURE_MOST = 28_000

export const getAgents = () => load('agents', [])
/** Every agent is for one side, Work or Personal, and the other side never gets it. */
export const agentsOf = (space) => getAgents().filter((item) => item.space === space)

const oneLine = (value, length) => line(String(value ?? '').replace(/\s+/g, ' '), length)

function clean(input, others) {
  const space = SPACES.includes(input.space) ? input.space : 'work'
  const name = oneLine(input.name, 60)
  if (!name) throw new Error('Give the agent a name.')
  // The plan picks an agent by its name, so no two on one side have the same one.
  if (others.some((item) => item.space === space && item.name.toLowerCase() === name.toLowerCase())) throw new Error(`You have an agent named ${name} already.`)
  const picture = String(input.picture ?? '')
  if (picture && !(picture.length <= PICTURE_MOST && PICTURE.test(picture))) throw new Error('A picture must be a PNG, JPEG or WebP of at most 20 KB.')
  const skills = (Array.isArray(input.skills) ? input.skills : []).filter((item) => typeof item === 'string' && SKILL_NAME.test(item))
  return {
    space, name, role: oneLine(input.role, 200), how: line(input.how, 10_000), knows: line(input.knows, 50_000),
    skills: [...new Set(skills)].slice(0, 20), face: FACES.includes(input.face) ? input.face : FACES[0], picture,
  }
}

export function addAgent(input) {
  const agents = getAgents()
  const agent = { id: newId(), ...clean(input, agents) }
  save('agents', [...agents, agent])
  return { id: agent.id }
}

export function changeAgent(id, input) {
  const agents = getAgents()
  const old = agents.find((item) => item.id === id)
  if (!old) throw new Error('That agent is no longer there.')
  // It stays on its side.
  const agent = { id, ...clean({ ...old, ...input, space: old.space }, agents.filter((item) => item !== old)) }
  save('agents', agents.map((item) => (item === old ? agent : item)))
}

export const removeAgent = (id) => save('agents', getAgents().filter((item) => item.id !== id))
