# Littleloop: instructions for Claude

## Tool use
- Always use the native Edit/MultiEdit tools to change files. Never use `sed` (or `awk`/`perl` one-liners) in Bash to edit files.
- Always use the native Grep tool to search file contents. Never run `grep` (or `rg`) in Bash.
- File searching: never use PowerShell `Select-String`, `grep`, or `findstr` in shell commands to search file contents. Always use the native Grep tool instead.
- Give these tools explicit, static paths (for example `C:\Users\Robert\OneDrive\Documents\GitHub\littleloop\src\features\daycare\learning.js`), not paths built from shell variables, globs or `cd`.
