import sys

# Read the file
file_path = '.github/workflows/build-apps.yml'
with open(file_path, 'r') as f:
    lines = f.readlines()

# Convert to list of strings without trailing newlines for easier manipulation
lines = [line.rstrip('\n') for line in lines]

# Define new content for Android step (replacing lines 44-46)
android_new_lines = [
    '        - name: Ensure Android platform is ready',
    '            run: |',
    '                if [ ! -d "android" ]; then npx cap add android; fi',
    '            npx cap copy android'
]

# Define new content for Windows installer renaming step (replacing lines 115-120)
windows_new_lines = [
    '    - name: Rename installer artifacts',
    '        shell: pwsh',
    '        run: |',
    '        Get-ChildItem -Path src-tauri/target/release/bundle -Recurse -Include *.exe -File | ForEach-Object {',
    '            $dest = Join-Path -Path $env:GITHUB_WORKSPACE -ChildPath "tactical-genius-windows-setup.exe"',
    '            Copy-Item -Path $_.FullName -Destination $dest',
    '        }'
]

# Replace Android step lines (44-46) with new lines
# Note: lines are 0-indexed, so we need to replace indices 43,44,45 (since line numbers in file start at 1)
# Let's verify the line numbers: line 44 is index 43, line 46 is index 45.
if len(lines) >= 46:
    # Replace lines 44-46 (indices 43-45) with new lines
    lines[43:46] = android_new_lines
else:
    print("Error: Not enough lines in file to replace Android step.", file=sys.stderr)
    sys.exit(1)

# Replace Windows installer renaming step lines (115-120) with new lines
# Line 115 is index 114, line 120 is index 119
if len(lines) >= 120:
    # Replace lines 115-120 (indices 114-119) with new lines
    lines[114:120] = windows_new_lines
else:
    print("Error: Not enough lines in file to replace Windows step.", file=sys.stderr)
    sys.exit(1)

# Write the modified content back to the file
with open(file_path, 'w') as f:
    for line in lines:
        f.write(line + '\n')

print("Workflow file edited successfully.")