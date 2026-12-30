import sys

file_path = '.github/workflows/build-apps.yml'

with open(file_path, 'r') as f:
    lines = f.readlines()

# Fix line 45 indentation: change 12 spaces to 8 spaces
# Line 45 currently is "            run: |" (12 spaces). We need "          run: |" (8 spaces).
# We'll replace the whole line.
if len(lines) > 44:  # 0-indexed, line 45 is index 44
    # Replace the entire line 45
    lines[44] = '          run: |\n'

# Remove duplicate line 48 (the second npx cap copy android)
# We need to find the line that says "            npx cap copy android" and is after the first copy line.
# Let's locate the first occurrence of "npx cap copy android" after the if block.
# We'll scan from line 46 onward.
duplicate_line_index = None
for i in range(46, len(lines)):
    if lines[i].strip() == 'npx cap copy android':
        # Check if this is the first occurrence after the if block
        # The if block ends at line 46 (the fi line). So the first copy line should be line 47.
        # We want to remove the second occurrence.
        # Let's check if line i is after line 46 (the fi line) and not the first copy line.
        # Actually, line 47 is the first copy line, line 48 is the duplicate.
        # So we want to remove line 48.
        # Let's just remove the line at index i if i == 47 (second copy) or i == 48?
        # Let's just remove the line at index 47 (the second copy).
        if i == 47:
            duplicate_line_index = i
            break

if duplicate_line_index is not None:
    del lines[duplicate_line_index]

# Write back the modified lines
with open(file_path, 'w') as f:
    for line in lines:
        f.write(line)

print("Final fixes applied.")