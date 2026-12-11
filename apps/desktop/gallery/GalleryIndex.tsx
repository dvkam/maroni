/** What the gallery page says about itself to the gallery test. */
export type GalleryManifest = {
  readonly entries: readonly string[];
  readonly states?: readonly { readonly name: string; readonly texts: readonly string[] }[];
  readonly cataloged?: boolean;
};

const link = (entry: string, state?: string) => {
  const query = new URLSearchParams({ entry, ...(state === undefined ? {} : { state }) });
  return `?${query.toString()}`;
};

/** A plain list of links for a person who opens the gallery page without naming a state. */
export const GalleryIndex = ({
  entries,
  states,
}: {
  entries: readonly string[];
  states?: GalleryManifest["states"];
}) => (
  <main style={{ padding: "24px", fontFamily: "system-ui, sans-serif" }}>
    <h1>Screen gallery</h1>
    <ul>
      {entries.map(entry => (
        <li key={entry}>
          <a href={link(entry)}>{entry}</a>
          {states !== undefined && (
            <ul>
              {states.map(({ name }) => (
                <li key={name}>
                  <a href={link(entry, name)}>{name}</a>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  </main>
);
