from pathlib import Path

path = Path("src/components/MLAdCreationDialog.tsx")
text = path.read_text(encoding="utf-8")

replacements = {
    "const selectedGrid = sizeGrids.find((g: any) => g.id === selectedGridId);":
        "const selectedGrid = sizeGrids.find((g: any) => String(g.id) === String(selectedGridId));",
    "value={sizeGrids.find((g: any) => g.id === selectedGridId)?.names?.MLB || sizeGrids.find((g: any) => g.id === selectedGridId)?.names?.MLA || selectedGridId || \"\"}":
        "value={sizeGrids.find((g: any) => String(g.id) === String(selectedGridId))?.names?.MLB || sizeGrids.find((g: any) => String(g.id) === String(selectedGridId))?.names?.MLA || selectedGridId || \"\"}"
}

for old, new in replacements.items():
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"Expected exactly 1 match for {old!r}, found {count}; aborting")
    text = text.replace(old, new, 1)

path.write_text(text, encoding="utf-8")
print("Size-grid ID comparisons normalized successfully")
