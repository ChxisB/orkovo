const at = (id) => document.getElementById(id)

/** Called by the app, see src/main.rs. */
window.problem = (why) => {
  at('why').textContent = why
  at('busy').hidden = true
  at('node').hidden = !why.includes('Node')
  for (const id of ['title', 'why', 'next']) at(id).hidden = false
}

// The app starts Orkovo every time this page loads.
at('again').addEventListener('click', (event) => {
  event.preventDefault()
  location.reload()
})
