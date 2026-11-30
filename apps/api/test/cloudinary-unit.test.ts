/** Cloudinary storage helpers that need no network. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadConfig } from '../src/config'
import { CloudinaryMediaStorage, parseCloudinaryUrl, signParams } from '../src/storage/cloudinary'

test('parseCloudinaryUrl reads key, secret and cloud name', () => {
  assert.deepEqual(parseCloudinaryUrl('cloudinary://123:s3cr3t@my-cloud'), {
    apiKey: '123',
    apiSecret: 's3cr3t',
    cloudName: 'my-cloud',
  })
  assert.throws(() => parseCloudinaryUrl('https://example.com'))
})

test('config accepts the line exactly as Cloudinary copies it', () => {
  const env = { DATABASE_URL: 'postgres://x@localhost/db', NODE_ENV: 'test' as const }
  for (const raw of ['CLOUDINARY_URL=cloudinary://123:abc@my-cloud', ' "cloudinary://123:abc@my-cloud" ']) {
    assert.equal(loadConfig({ ...env, CLOUDINARY_URL: raw }).CLOUDINARY_URL, 'cloudinary://123:abc@my-cloud')
  }
  assert.equal(loadConfig({ ...env, CLOUDINARY_URL: '' }).CLOUDINARY_URL, undefined)
})

test('signParams matches the example in the Cloudinary docs', () => {
  const sig = signParams(
    { eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop', public_id: 'sample_image', timestamp: '1315060510' },
    'abcd',
  )
  assert.equal(sig, 'bfd09f95f331f558cbd1320e67aa8d488770583e')
})

test('media storage never serves or deletes foreign URLs', async () => {
  const media = new CloudinaryMediaStorage(parseCloudinaryUrl('cloudinary://k:s@demo'))
  assert.equal(await media.get(), null)
  // Not ours: no network call is made, so these resolve without throwing.
  await media.delete('/media/menu/00000000-0000-0000-0000-000000000000.jpg')
  await media.delete('https://res.cloudinary.com/other/image/upload/v1/baladna/media/x.jpg')
})
