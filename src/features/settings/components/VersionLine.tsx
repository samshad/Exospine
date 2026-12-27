interface VersionLineProps {
  readonly version: string;
  readonly onCopy: () => void;
}

/** The last line of Settings: "Exospine <version>"; tapping it copies the version. */
export function VersionLine({ version, onCopy }: VersionLineProps) {
  return (
    <button
      type="button"
      aria-label={`Copy version ${version}`}
      onClick={onCopy}
      className="self-start text-sm text-muted-foreground underline-offset-4 hover:underline"
    >
      Exospine {version}
    </button>
  );
}
