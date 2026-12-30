import { scriptJson, siteStructuredData } from '@/lib/search/structured-data';

/**
 * What search engines read about Abar, on the home page only (lib/search/structured-data.ts).
 * Data, not a script: the browser runs nothing and shows nothing.
 */
export function SiteStructuredData() {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: scriptJson(siteStructuredData()) }}
    />
  );
}
