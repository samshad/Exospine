interface VersionLineProps {
  readonly version: string;
  readonly onCopy: () => void;
}

/** The last line of Settings: "Exospine <version and build code>"; tapping it copies both. */
export function VersionLine({ version, onCopy }: VersionLineProps) {
  return (
    <button
      type="button"
      aria-label={`Copy version ${version}`}
      onClick={onCopy}
      className="min-h-11 max-w-full self-start py-2 text-left text-sm wrap-anywhere text-muted-foreground underline-offset-4 hover:underline"
    >
      Exospine {version}
    </button>
  );
}
