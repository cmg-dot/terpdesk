/** A heading in two weights: a bold lead and a light rest, on one line of thought ("Every screen, one workspace."). Server markup. */
export function EditorialHeading({ as: Tag, id, bold, light, className = "" }: { as: "h2" | "h3"; id?: string; bold: string; light: string; className?: string }) {
  return (
    <Tag id={id} className={className}>
      <span className="font-bold">{bold}</span> <span className="font-light">{light}</span>
    </Tag>
  );
}
