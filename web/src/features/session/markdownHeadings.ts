// Answers authored by a model may start at ###, ##### or another arbitrary level.
// The page already has one h1 (session title), so normalize headings in document
// order: never below h2, and never jump more than one level deeper than the
// preceding heading. Text, code, links and visual placement are untouched.
type MarkdownTreeNode = { type?: unknown; depth?: unknown; children?: unknown };

export function remarkNormalizeHeadingOrder(): (tree: unknown) => void {
  return (tree: unknown): void => {
    let previousLevel = 1;
    const walk = (value: unknown): void => {
      if (!value || typeof value !== 'object') return;
      const node = value as MarkdownTreeNode;
      if (node.type === 'heading' && typeof node.depth === 'number') {
        const requested = Math.trunc(node.depth);
        const wanted = Math.max(2, Math.min(6, requested));
        const level = Math.min(wanted, previousLevel + 1);
        node.depth = level;
        previousLevel = level;
      }
      if (Array.isArray(node.children)) for (const child of node.children) walk(child);
    };
    walk(tree);
  };
}
