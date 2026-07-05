/** MetaAccount row primary key (Prisma UUID) — not Meta numeric act_* id or display name. */
export type MetaAccountDbId = string & { readonly __brand: 'MetaAccountDbId' };

const META_ACCOUNT_DB_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isMetaAccountDbId(value: string | null | undefined): value is MetaAccountDbId {
  return Boolean(value && META_ACCOUNT_DB_ID_RE.test(value));
}

export function asMetaAccountDbId(value: string): MetaAccountDbId | null {
  return isMetaAccountDbId(value) ? value : null;
}
