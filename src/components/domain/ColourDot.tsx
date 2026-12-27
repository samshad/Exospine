/** A small round colour sample; `null` is an empty ring. `colour` is a CSS colour. */
export function ColourDot({ colour }: { colour: string | null }) {
  return (
    <span
      aria-hidden="true"
      className="size-4 shrink-0 rounded-full ring-1 ring-foreground/20"
      style={colour === null ? undefined : { backgroundColor: colour }}
    />
  );
}
