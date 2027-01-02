// The made-up projects that the videos use. A scene takes the ones it needs. The first one is the one Home starts with.
const page = (title, body) => `<!doctype html>\n<title>${title}</title>\n<h1>${title}</h1>\n<p>${body}</p>\n`

export const PROJECTS = [
  {
    name: 'Lakeside Cabins', space: 'work',
    files: {
      'README.md': '# Lakeside Cabins\n\nThe booking website.\n',
      'package.json': '{ "name": "lakeside-cabins", "private": true }\n',
      'index.html': page('Lakeside Cabins', 'Book a cabin by the water.'),
      'src/checkout.js': 'export const total = (nights, price) => nights * price\n',
      'src/emails.js': 'export const confirmation = (guest) => `Hello ${guest.name}, your cabin is booked.`\n',
      'src/calendar.js': 'export const isFree = (bookings, day) => !bookings.some((booking) => booking.days.includes(day))\n',
    },
  },
  {
    name: 'Corner Shop API', space: 'work',
    files: { 'README.md': '# Corner Shop API\n\nStock and orders for a small shop.\n', 'server.js': 'export const stock = new Map()\n' },
  },
  {
    name: 'Team Handbook', space: 'work',
    files: { 'README.md': '# Team Handbook\n\nHow we work.\n', 'holidays.md': '# Holidays\n\nAsk two weeks ahead.\n' },
  },
  {
    name: 'Summer Fair', space: 'personal',
    files: { 'README.md': '# Summer Fair\n\nStalls, helpers and the day plan.\n' },
  },
  {
    name: 'Family Recipes', space: 'personal',
    files: { 'README.md': '# Family Recipes\n', 'soup.md': '# Tomato soup\n\nTomatoes, onion, stock.\n' },
  },
]
