import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import multer from 'multer'

function storageDirectory() {
  return path.resolve(
    process.env.PRIVATE_UPLOAD_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '../private_uploads'),
  )
}
const extensionsByMime = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
}

const storage = multer.diskStorage({
  destination(_request, _file, callback) {
    const directory = storageDirectory()
    mkdir(directory, { recursive: true })
      .then(() => callback(null, directory))
      .catch(callback)
  },
  filename(_request, file, callback) {
    callback(null, `${randomUUID()}${extensionsByMime[file.mimetype] || '.bin'}`)
  },
})

const uploadKycDocument = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter(_request, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase()
    const valid = (file.mimetype === 'image/jpeg' && ['.jpg', '.jpeg'].includes(extension))
      || (file.mimetype === 'image/png' && extension === '.png')
      || (file.mimetype === 'application/pdf' && extension === '.pdf')
    if (!valid) return callback(new Error('Upload a JPG, PNG, or PDF file only.'))
    return callback(null, true)
  },
})

export default uploadKycDocument
