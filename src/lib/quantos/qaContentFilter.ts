export type QaAuthorLike =
  | {
      handle?: string | null
      displayName?: string | null
    }
  | null
  | undefined

const QA_HANDLE_LOCAL_PATTERNS = [
  /^(?:audit|qa)(?:[._-]|$|\d)/i,
  /^(?:e2e|smoke)(?:[._-]|$|\d)/i,
  /^(?:test(?:er|user|account)?|dummy)(?:[._-]|$|\d)/i,
]

const QA_DISPLAY_NAME_PATTERNS = [
  /\baudit\s*tester(?:\s*\d+)?\b/i,
  /\baudit\s*[-_#]?\s*\d+\b/i,
  /\bqa\s*(?:tester|bot|account|user|run)\b/i,
  /\bqa\s*[-_#]\s*[a-z0-9]+\b/i,
  /\be2e\s*(?:tester|test|user|account)\b/i,
  /\bsmoke\s*test(?:er)?\b/i,
  /\btest\s*(?:account|user|tester)\b/i,
]

export function isQaTestAccount(author: QaAuthorLike): boolean {
  if (!author) return false

  const handle = author.handle?.trim().toLowerCase()
  if (handle) {
    const localPart = handle.split('.')[0] ?? ''
    if (QA_HANDLE_LOCAL_PATTERNS.some(pattern => pattern.test(localPart))) {
      return true
    }
  }

  const displayName = author.displayName?.trim()
  if (displayName) {
    if (QA_DISPLAY_NAME_PATTERNS.some(pattern => pattern.test(displayName))) {
      return true
    }
  }

  return false
}

export function isQaTestFeedItem(item: {
  post?: {author?: QaAuthorLike}
}): boolean {
  return isQaTestAccount(item.post?.author)
}

export function filterQaTestFeed<
  T extends {
    post?: {author?: QaAuthorLike}
  },
>(feed: readonly T[] | null | undefined): T[] {
  if (!feed) return []
  return feed.filter(item => !isQaTestFeedItem(item))
}
