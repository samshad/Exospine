// The tool names and argument names of every platform, once for the guard and the context cap.
export const FILE_TOOL =
  /^(?:Write|Edit|MultiEdit|NotebookEdit|write_file|edit_file|write_to_file|replace_file_content|multi_replace_file_content)$/i;
export const SHELL_TOOL = /^(?:Bash|PowerShell|run_command)$/i;

/** The paths a file tool is given, whatever its version calls them. */
export const pathsOf = (args) =>
  [args.file_path, args.path, args.notebook_path, args.Path, args.TargetFile].filter((path) => typeof path === 'string' && path);
