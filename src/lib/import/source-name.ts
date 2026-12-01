// Where a record came from is not shown (owner decision): imported sources are stored and
// shown as "unknown", whatever the uploaded or local file was called. The real path is only
// used to read the file. Verification uploads keep their `zz-verify-*` name so that
// `npm run verify:cleanup` can still find them.

export const HIDDEN_SOURCE_NAME = 'unknown'

const VERIFY_PREFIX = 'zz-verify-'

/** The name stored in import_sources.filename and written into Addendum markers. */
export function storedSourceName(filename: string): string {
  return filename.startsWith(VERIFY_PREFIX) ? filename : HIDDEN_SOURCE_NAME
}
