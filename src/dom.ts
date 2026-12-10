/**
 * the document a host belongs to: the mounts make their elements in it and keep their styles in its
 * head. A host with none (a document node's `ownerDocument` is null) cannot be mounted on
 */
export function documentOf(host: HTMLElement): Document {
  const doc: Document | null = host.ownerDocument;
  if (doc === null) { throw new Error('markgraphs: the host has no document'); }
  return doc;
}
