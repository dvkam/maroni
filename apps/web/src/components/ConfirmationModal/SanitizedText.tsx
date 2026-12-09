import { Text, type TextProps } from "@maroni/components/ui";
import sanitizeHtml from "sanitize-html";

// Kept in its own module so sanitize-html (and the parsers it bundles) is only downloaded when a
// confirmation with a description is shown.
export const SanitizedText = ({ html, ...props }: { html: string } & TextProps) => (
  <Text {...props} dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />
);
