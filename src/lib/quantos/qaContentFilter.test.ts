import {filterQaTestFeed, isQaTestAccount} from './qaContentFilter'

describe('qaContentFilter', () => {
  it('detects audit and QA test accounts by handle', () => {
    expect(
      isQaTestAccount({
        handle: 'audit144.quantzing.quantrinity.com',
        displayName: 'Audit Tester144',
      }),
    ).toBe(true)
    expect(isQaTestAccount({handle: 'audit144zing.quantzing.com'})).toBe(true)
    expect(
      isQaTestAccount({handle: 'someone', displayName: 'Audit Tester144'}),
    ).toBe(true)
    expect(isQaTestAccount({handle: 'qa-r1-a.quantzing.quantrinity.com'})).toBe(
      true,
    )
    expect(isQaTestAccount({handle: 'qa_1.quantzing.com'})).toBe(true)
    expect(isQaTestAccount({handle: 'e2e-runner.quantzing.com'})).toBe(true)
    expect(isQaTestAccount({handle: 'testuser12.quantzing.com'})).toBe(true)
  })

  it('detects audit and QA test accounts by display name', () => {
    expect(
      isQaTestAccount({handle: 'someone', displayName: 'Audit Tester144'}),
    ).toBe(true)
    expect(
      isQaTestAccount({handle: 'someone', displayName: 'Audit152 poll'}),
    ).toBe(true)
    expect(isQaTestAccount({handle: 'someone', displayName: 'QA Tester'})).toBe(
      true,
    )
    expect(
      isQaTestAccount({handle: 'someone', displayName: 'E2E tester'}),
    ).toBe(true)
  })

  it('does not hide regular accounts', () => {
    expect(
      isQaTestAccount({handle: 'alice.quantzing.com', displayName: 'Alice'}),
    ).toBe(false)
    expect(
      isQaTestAccount({handle: 'qasim.quantzing.com', displayName: 'Qasim'}),
    ).toBe(false)
    expect(
      isQaTestAccount({
        handle: 'auditor.quantzing.com',
        displayName: 'Auditor',
      }),
    ).toBe(false)
    expect(
      isQaTestAccount({handle: 'someone', displayName: 'Quality Notes'}),
    ).toBe(false)
    expect(isQaTestAccount(undefined)).toBe(false)
  })

  it('filters QA posts out of a feed', () => {
    const feed = [
      {post: {author: {handle: 'audit144.quantzing.quantrinity.com'}}},
      {post: {author: {handle: 'alice.quantzing.com'}}},
      {post: {author: {handle: 'qa-r1-a.quantzing.quantrinity.com'}}},
      {post: {author: {handle: 'bob.quantzing.com'}}},
    ]

    expect(filterQaTestFeed(feed).map(item => item.post.author.handle)).toEqual(
      ['alice.quantzing.com', 'bob.quantzing.com'],
    )
  })
})
