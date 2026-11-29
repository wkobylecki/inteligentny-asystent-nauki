import { Hono } from 'hono'

import { privateJson } from '../auth'
import { aiMode } from '../ai'
import { AiError, extractTextFromImage } from '../ai'
import type { AppContext } from '../env'

export const ai = new Hono<AppContext>()

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const MAX_DATA_URL = 8 * 1024 * 1024

// OCR / vision. The image is sent straight to the model and never stored, so
// there is no orphaned R2 object to clean up and nothing sensitive lingers.
ai.post('/vision', async (c) => {
  const input = await c.req.json<{ image?: string }>()
  const image = input.image ?? ''
  if (!image.startsWith('data:image/')) return c.json({ error: 'Nieprawidłowy plik obrazu.' }, 400)
  const mime = image.slice(5, image.indexOf(';'))
  if (!IMAGE_TYPES.has(mime)) return c.json({ error: 'Dozwolone są pliki PNG, JPEG, WebP lub GIF.' }, 400)
  if (image.length > MAX_DATA_URL) return c.json({ error: 'Zdjęcie jest zbyt duże (limit 8 MB).' }, 400)
  try {
    const result = await extractTextFromImage(c.env, image)
    return privateJson(c, { text: result.text, mode: result.mode })
  } catch (error) {
    if (error instanceof AiError) return c.json({ error: error.message, code: 'ai_error' }, error.status as 502)
    throw error
  }
})

ai.get('/status', (c) => privateJson(c, { mode: aiMode(c.env) }))
