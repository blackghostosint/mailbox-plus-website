import type { ArticleFrontmatter } from '../../../scripts/lib/article-schema';

export type { ArticleFrontmatter };

export interface Article {
  frontmatter: ArticleFrontmatter;
  content: string;
}
