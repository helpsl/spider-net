// Unique numeric ids for walls/portals/lights. Date.now() alone collides when two
// objects are created in the same millisecond (e.g. splitting a wall).
let lastId = Date.now()

export const newId = () => ++lastId

// Called after loading a map so new ids never collide with loaded ones.
export const reserveIds = (items: { id: number }[]) => {
  for (const it of items) if (it.id > lastId) lastId = it.id
}
