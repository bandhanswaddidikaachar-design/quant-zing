import {dmBlobCid, getDmImagesView} from './messageImages'

jest.mock('#/lib/constants', () => ({QUANTZING_SERVICE: 'https://qz.test'}))

const DID = 'did:plc:sender'
const blob = (ref: unknown) => ({
  $type: 'blob',
  ref,
  mimeType: 'image/jpeg',
  size: 10,
})

describe('dmBlobCid', () => {
  it('reads the JSON, string and legacy ref shapes', () => {
    expect(dmBlobCid(blob({$link: 'bafyA'}))).toBe('bafyA')
    expect(dmBlobCid(blob('bafyB'))).toBe('bafyB')
    expect(dmBlobCid({cid: 'bafyC', mimeType: 'image/png'})).toBe('bafyC')
  })

  it('rejects refs that do not name a CID', () => {
    expect(dmBlobCid(null)).toBeUndefined()
    expect(dmBlobCid(blob({}))).toBeUndefined()
    expect(dmBlobCid(blob({$link: ''}))).toBeUndefined()
  })
})

describe('getDmImagesView', () => {
  it('turns the stored input form into a view on the sender blob URL', () => {
    const view = getDmImagesView(
      {
        $type: 'app.bsky.embed.images',
        images: [
          {
            image: blob({$link: 'bafyA'}),
            alt: 'a cat',
            aspectRatio: {width: 4, height: 3},
          },
        ],
      },
      DID,
    )
    const url = 'https://qz.test/blob/did%3Aplc%3Asender/bafyA'
    expect(view).toEqual({
      $type: 'app.bsky.embed.images#view',
      images: [
        {
          thumb: url,
          fullsize: url,
          alt: 'a cat',
          aspectRatio: {width: 4, height: 3},
        },
      ],
    })
  })

  it('passes the optimistic view through', () => {
    const view = getDmImagesView(
      {
        $type: 'app.bsky.embed.images#view',
        images: [{thumb: 'file:///t.jpg', fullsize: 'file:///t.jpg', alt: ''}],
      },
      DID,
    )
    expect(view?.images[0].fullsize).toBe('file:///t.jpg')
  })

  it('drops unsafe URIs, bad refs and extra images', () => {
    expect(
      getDmImagesView(
        {
          $type: 'app.bsky.embed.images#view',
          images: [{thumb: 'javascript:1', fullsize: 'javascript:1', alt: ''}],
        },
        DID,
      ),
    ).toBeUndefined()

    const many = getDmImagesView(
      {
        $type: 'app.bsky.embed.images',
        images: [
          {image: blob({}), alt: ''},
          ...['1', '2', '3', '4', '5'].map(n => ({
            image: blob({$link: `bafy${n}`}),
            alt: '',
            aspectRatio: {width: 0, height: 1},
          })),
        ],
      },
      DID,
    )
    expect(many?.images).toHaveLength(3)
    expect(many?.images[0].aspectRatio).toBeUndefined()
  })

  it('ignores other embeds and missing senders', () => {
    expect(getDmImagesView(undefined, DID)).toBeUndefined()
    expect(
      getDmImagesView({$type: 'app.bsky.embed.record#view', images: []}, DID),
    ).toBeUndefined()
    expect(
      getDmImagesView(
        {
          $type: 'app.bsky.embed.images',
          images: [{image: blob({$link: 'bafyA'}), alt: ''}],
        },
        undefined,
      ),
    ).toBeUndefined()
  })
})
