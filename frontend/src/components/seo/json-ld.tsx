/**
 * Server-safe JSON-LD script tag for structured data.
 *
 * `JSON.stringify` does not escape `<`, so a `</script>` inside any string
 * value — a business name, bio, post body, anything an end user can set —
 * closes this tag early and lets the rest of the page attacker-controlled
 * HTML/script run for every visitor. Found 2026-09-18: business and post
 * pages both feed user-editable text (name, blurb) straight into this
 * component. Escaping every `<` to its unicode form keeps the JSON valid
 * (JSON strings allow arbitrary unicode escapes) while making a breakout
 * impossible — there is no longer a literal `<` in the emitted markup for
 * a browser to parse as a tag.
 */
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: json }}
    />
  );
}
