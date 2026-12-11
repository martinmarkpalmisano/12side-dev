# 12side-dev
Development and staging environment for 12side

## DEV v108: Account deletion

Run `supabase/11_account_deletion.sql` in the DEV SQL Editor before testing. This migration adds self-service hard deletion for the authenticated caller only and restricts residual access tokens of deleted users; the migration does not delete existing accounts. In You → Settings → Delete my account, confirm by typing DELETE. Storage photos (including orphaned uploads) are removed via the Storage API before the final Auth deletion RPC. Existing cascading foreign keys remove personal activity; community spot catalogue entries remain without attribution. The operation cannot be atomic across Storage and Postgres: if a failure occurs after deleting photos, retry with the same account or contact support. Test with disposable DEV accounts, including Google sign-in, photos, sessions and a second unaffected user. Verify Auth user, database rows and Storage objects, and access from a previously issued token. Do not promote to PROD until the migration and full test pass.
