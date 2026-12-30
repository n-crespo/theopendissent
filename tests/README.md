# Tests

## Usage

```sh
pnpm test
pnpm test:no-emulators # assumes backend is running locally (pnpm emulate/dev/functions:watch)
pnpm vitest run tests/share-post.test.ts # run one test file, also assumes backend is running
```

## Database Security Rules Tests

- READS
  - DENIES
    - public user
      - read to users/
      - read to users/{uid}
      - read to users/{uid}/posts
      - read to users/{uid}/replies
      - read to users/{uid}/notifications
      - read to users/{uid}/subreplies
      - read to users/{uid}/displayName
      - read to users/{uid}/email
      - read to users/{uid}/postInteractions
    - some user B
      - read to users/{uidA}
      - read to users/{uidA}/posts
      - read to users/{uidA}/replies
      - read to users/{uidA}/notifications
      - read to users/{uidA}/subreplies
      - read to users/{uidA}/displayName
      - read to users/{uidA}/email
      - read to users/{uidA}/postInteractions
  - ALLOWS
    - public user read to posts/, replies/, subreplies/
    - auth user read to posts/, replies/, subreplies/
    - user A read from users/uidA/notifications/test

- WRITES
  - protected fields
    - DENIES
      - public/other user to posts/postId/replyCount
      - public/other user to replies/replyId/replyCount
      - public user to replies/reply or posts/post or subreplies/subreply
    - ALLOWS
      - user A write to users/uidA/notifications/test
  - post creation
    - DENIES
      - without profile receipt
      - without ownership receipt
      - without main object (with profile XOR ownership) (2)
      - not logged in
      - user B write to users/uidA/posts/evil
      - including userId
      - timestamp missing
      - over 600 chars
    - ALLOWS
      - with profile receipt + ownership receipt + required fields
  - reply creation
    - DENIES
      - without profile receipt
      - without ownership receipt
      - without main object (with profile XOR ownership) (2)
      - not logged in
      - user B write to users/uidA/replies/evil
      - including userId
      - timestamp missing
      - over 600 chars
      - out of range interactionScore
      - wrong parentPostId
      - missing parentPostId
      - missing interactionScore
    - ALLOWS
      - with profile receipt + ownership receipt + required fields (parentPostId, interactionScore)
  - subreply creation
    - DENIES
      - without profile receipt
      - without ownership receipt
      - without main object (with profile XOR ownership) (2)
      - not logged in
      - user B write to users/uidA/subreplies/evil
      - including userId
      - timestamp missing
      - over 600 chars
      - wrong parentPostId
      - wrong rootPostId
      - missing parentPostId
      - missing rootPostId
    - ALLOWS
      - with profile receipt + ownership receipt + required fields (parentPostId, rootPostId)

  - server timestamps (post/reply/subreply)
    - DENIES
      - creating with a client-chosen timestamp (3)
      - recreating a deleted id with its old timestamp (3)
    - ALLOWS
      - recreating a deleted id with the server timestamp (3)

  - ownership (post/reply/subreply)
    - DENIES
      - claiming existing content that has no lookup (3)
      - removing the lookup while the content exists (3)
      - any write when the lookup points to other content (6)
    - ALLOWS
      - removing the lookup once the content is gone (3)

- DELETES
  - ALLOWS
    - deleting post (that doesnt have userId field) with both receipts sent
  - DENIES
    - deleting post (that doesnt have userId field) with only profile receipt
    - deleting post (that doesnt have userId field) with only ownership receipt
      - without main object (with profile XOR ownership) (2)
    - non-owner delete (post/reply/subreply) (3)

- EDITS
  - ALLOWS
    - owner edit postContent
    - owner edit within the 15 min edit window (post/reply/subreply) (3)
    - owner delete after the edit window (3)
    - replying to a post/reply whose edit window has closed
    - owner edit/delete of content that has legacy fields (3)
  - DENIES
    - non-owner edit postContent
    - owner edit of postContent and/or editedAt after the edit window (3)
    - removing postContent from existing content (3)
    - edit of content with no numeric timestamp (3)
    - removing, replacing or adding a timestamp (3)
    - removing editedAt (3)
    - removing replyCount (post/reply) (2)
    - changing or removing the author name of existing content (3)
    - an edit time that is negative, non-numeric or in the future (3)
    - adding unknown fields (3)
