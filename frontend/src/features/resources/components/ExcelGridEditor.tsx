import React, { useState, useRef, useCallback } from "react";
import { Plus, Trash2, PlusCircle, FileSpreadsheet, X, Edit2, Check, Undo2, Redo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface SheetData {
  name: string;
  data: string[][];
}

export interface ExcelGridEditorProps {
  initialSheets?: SheetData[];
  onChange?: (sheets: SheetData[], markdown: string) => void;
  className?: string;
  disabled?: boolean;
}

const DEFAULT_ROWS = 15;
const DEFAULT_COLS = 10;

function createEmptyGrid(rows = DEFAULT_ROWS, cols = DEFAULT_COLS): string[][] {
  return Array.from({ length: rows }, () => Array(cols).fill(""));
}

function getColumnLabel(index: number): string {
  let label = "";
  let i = index;
  while (i >= 0) {
    label = String.fromCharCode(65 + (i % 26)) + label;
    i = Math.floor(i / 26) - 1;
  }
  return label;
}

export function parsePastedTextToRows(text: string): string[][] {
  if (!text || !text.trim()) return [];

  const rawLines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (rawLines.length === 0) return [];

  // Check if delimiter is tab
  if (rawLines.some((l) => l.includes("\t"))) {
    return rawLines.map((l) => l.split("\t").map((c) => c.trim()));
  }

  // Check if delimiter is pipe (markdown table)
  if (rawLines.every((l) => l.startsWith("|") && l.endsWith("|"))) {
    return rawLines
      .filter((l) => !/^\|[\s\-:|]+\|$/.test(l)) // skip markdown separator row
      .map((l) =>
        l
          .slice(1, -1)
          .split(/(?<!\\)\|/)
          .map((c) => c.trim().replace(/\\\|/g, "|"))
      );
  }

  // Check if delimiter is comma or semicolon
  if (rawLines.some((l) => l.includes(",") || l.includes(";"))) {
    const delim = rawLines[0].includes(",") ? "," : ";";
    return rawLines.map((l) => l.split(delim).map((c) => c.trim()));
  }

  // Otherwise, split lines by 1 or more spaces (or 2+ spaces / dashes / bullets)
  return rawLines.map((line) => {
    // Strip leading list bullet if any, e.g. "-nginx" or "- nginx" -> "nginx"
    let clean = line;
    if (clean.startsWith("-") || clean.startsWith("*") || clean.startsWith("•")) {
      clean = clean.replace(/^[-*•]\s*/, "");
    }

    // Split by whitespace (tabs or 1+ spaces)
    // For example: "nginx  1.30.5 custom" -> ["nginx", "1.30.5", "custom"]
    return clean.split(/\s+/).map((c) => c.trim()).filter(Boolean);
  });
}

export function sheetsToMarkdown(sheets: SheetData[]): string {
  const sections: string[] = [];

  for (const sheet of sheets) {
    // Find boundaries of non-empty content
    let maxR = -1;
    let maxC = -1;

    for (let r = 0; r < sheet.data.length; r++) {
      for (let c = 0; c < (sheet.data[r]?.length || 0); c++) {
        if (sheet.data[r][c]?.trim()) {
          if (r > maxR) maxR = r;
          if (c > maxC) maxC = c;
        }
      }
    }

    if (maxR === -1 || maxC === -1) {
      continue;
    }

    const colCount = Math.max(1, maxC + 1);
    const rowCount = maxR + 1;

    // Header row is row 0
    const headerRow: string[] = [];
    for (let c = 0; c < colCount; c++) {
      const val = (sheet.data[0]?.[c] || "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
      headerRow.push(val || getColumnLabel(c));
    }

    const separatorRow = new Array(colCount).fill("---");
    const bodyRows: string[][] = [];

    for (let r = 1; r < rowCount; r++) {
      const rowVals: string[] = [];
      for (let c = 0; c < colCount; c++) {
        const val = (sheet.data[r]?.[c] || "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
        rowVals.push(val);
      }
      bodyRows.push(rowVals);
    }

    // If only 1 row was entered, add at least 1 empty body row for standard markdown table
    if (bodyRows.length === 0) {
      bodyRows.push(new Array(colCount).fill(""));
    }

    const mdLines = [
      `| ${headerRow.join(" | ")} |`,
      `| ${separatorRow.join(" | ")} |`,
      ...bodyRows.map((r) => `| ${r.join(" | ")} |`),
    ];

    const tableMd = mdLines.join("\n");
    if (sheets.length > 1) {
      sections.push(`### Sheet: ${sheet.name}\n\n${tableMd}`);
    } else {
      sections.push(tableMd);
    }
  }

  return sections.join("\n\n");
}

export function markdownToSheets(md: string): SheetData[] {
  if (!md || !md.trim()) {
    return [{ name: "Sheet1", data: createEmptyGrid() }];
  }

  const lines = md.split(/\r?\n/);
  const sheets: SheetData[] = [];
  let currentSheetName = "Sheet1";
  let currentRows: string[][] = [];

  const flushSheet = () => {
    if (currentRows.length > 0) {
      // Pad to standard minimum dimensions
      const maxCols = Math.max(DEFAULT_COLS, ...currentRows.map((r) => r.length));
      const paddedRows = currentRows.map((r) => {
        const copy = [...r];
        while (copy.length < maxCols) copy.push("");
        return copy;
      });
      while (paddedRows.length < DEFAULT_ROWS) {
        paddedRows.push(new Array(maxCols).fill(""));
      }
      sheets.push({ name: currentSheetName, data: paddedRows });
      currentRows = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // Sheet title marker: ### Sheet: SheetName
    const sheetMatch = line.match(/^###\s+Sheet:\s*(.+)$/i);
    if (sheetMatch) {
      flushSheet();
      currentSheetName = sheetMatch[1].trim() || `Sheet${sheets.length + 1}`;
      continue;
    }

    // Table row
    if (line.startsWith("|") && line.endsWith("|")) {
      const cells = line
        .slice(1, -1)
        .split(/(?<!\\)\|/)
        .map((c) => c.trim().replace(/\\\|/g, "|"));

      // Skip separator row
      if (cells.every((c) => /^:?-+:?$/.test(c))) {
        continue;
      }
      currentRows.push(cells);
    }
  }

  flushSheet();

  if (sheets.length === 0) {
    sheets.push({ name: "Sheet1", data: createEmptyGrid() });
  }

  return sheets;
}

export const ExcelGridEditor: React.FC<ExcelGridEditorProps> = ({
  initialSheets,
  onChange,
  className,
  disabled = false,
}) => {
  const [sheets, setSheets] = useState<SheetData[]>(() => {
    if (initialSheets && initialSheets.length > 0) {
      return initialSheets;
    }
    return [{ name: "Sheet1", data: createEmptyGrid() }];
  });

  const [activeSheetIndex, setActiveSheetIndex] = useState(0);
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number } | null>(null);
  const [selectionRange, setSelectionRange] = useState<{
    startRow: number;
    startCol: number;
    endRow: number;
    endCol: number;
  } | null>(null);
  const isMouseDownRef = useRef(false);
  const [editingSheetNameIdx, setEditingSheetNameIdx] = useState<number | null>(null);
  const [tempSheetName, setTempSheetName] = useState("");

  const gridContainerRef = useRef<HTMLDivElement>(null);
  const cellInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  // Undo / Redo History stack for Excel grid
  const historyRef = useRef<SheetData[][]>([sheets]);
  const historyIndexRef = useRef<number>(0);

  const pushHistory = (newSheets: SheetData[]) => {
    const history = historyRef.current;
    const currentIndex = historyIndexRef.current;
    const updated = history.slice(0, currentIndex + 1);
    updated.push(JSON.parse(JSON.stringify(newSheets)));
    if (updated.length > 50) updated.shift();
    historyRef.current = updated;
    historyIndexRef.current = updated.length - 1;
  };

  const handleUndo = () => {
    if (historyIndexRef.current > 0) {
      historyIndexRef.current--;
      const prevSheets = JSON.parse(JSON.stringify(historyRef.current[historyIndexRef.current]));
      setSheets(prevSheets);
      if (onChange) {
        onChange(prevSheets, sheetsToMarkdown(prevSheets));
      }
    }
  };

  const handleRedo = () => {
    if (historyIndexRef.current < historyRef.current.length - 1) {
      historyIndexRef.current++;
      const nextSheets = JSON.parse(JSON.stringify(historyRef.current[historyIndexRef.current]));
      setSheets(nextSheets);
      if (onChange) {
        onChange(nextSheets, sheetsToMarkdown(nextSheets));
      }
    }
  };

  // Keep activeSheet within valid range
  const validSheetIndex = Math.min(Math.max(0, activeSheetIndex), sheets.length - 1);
  const currentSheet = sheets[validSheetIndex] || { name: "Sheet1", data: createEmptyGrid() };
  const currentData = currentSheet.data;

  const triggerChange = useCallback(
    (newSheets: SheetData[], recordHistory = true) => {
      setSheets(newSheets);
      if (recordHistory) {
        pushHistory(newSheets);
      }
      if (onChange) {
        const md = sheetsToMarkdown(newSheets);
        onChange(newSheets, md);
      }
    },
    [onChange]
  );

  // Clear selected range or cell contents
  const clearSelection = useCallback(() => {
    if (!selectionRange && !selectedCell) return;

    const startR = selectionRange
      ? Math.min(selectionRange.startRow, selectionRange.endRow)
      : selectedCell!.row;
    const endR = selectionRange
      ? Math.max(selectionRange.startRow, selectionRange.endRow)
      : selectedCell!.row;
    const startC = selectionRange
      ? Math.min(selectionRange.startCol, selectionRange.endCol)
      : selectedCell!.col;
    const endC = selectionRange
      ? Math.max(selectionRange.startCol, selectionRange.endCol)
      : selectedCell!.col;

    const updatedSheets = sheets.map((sheet, sIdx) => {
      if (sIdx !== validSheetIndex) return sheet;
      const updatedData = sheet.data.map((row, rIdx) => {
        if (rIdx < startR || rIdx > endR) return row;
        const newRow = [...row];
        for (let c = startC; c <= endC; c++) {
          newRow[c] = "";
        }
        return newRow;
      });
      return { ...sheet, data: updatedData };
    });

    triggerChange(updatedSheets);
  }, [selectionRange, selectedCell, sheets, validSheetIndex, triggerChange]);

  // Copy selected range as TSV
  const copySelection = useCallback(() => {
    if (!selectionRange && !selectedCell) return;

    const startR = selectionRange
      ? Math.min(selectionRange.startRow, selectionRange.endRow)
      : selectedCell!.row;
    const endR = selectionRange
      ? Math.max(selectionRange.startRow, selectionRange.endRow)
      : selectedCell!.row;
    const startC = selectionRange
      ? Math.min(selectionRange.startCol, selectionRange.endCol)
      : selectedCell!.col;
    const endC = selectionRange
      ? Math.max(selectionRange.startCol, selectionRange.endCol)
      : selectedCell!.col;

    const tsvRows: string[] = [];
    for (let r = startR; r <= endR; r++) {
      const rowVals: string[] = [];
      for (let c = startC; c <= endC; c++) {
        rowVals.push(currentData[r]?.[c] || "");
      }
      tsvRows.push(rowVals.join("\t"));
    }

    const tsvText = tsvRows.join("\n");
    if (navigator.clipboard) {
      navigator.clipboard.writeText(tsvText).catch(() => {});
    }
  }, [selectionRange, selectedCell, currentData]);

  const handleCellChange = (rowIndex: number, colIndex: number, value: string) => {
    const updatedSheets = sheets.map((sheet, sIdx) => {
      if (sIdx !== validSheetIndex) return sheet;
      const updatedData = sheet.data.map((row, rIdx) => {
        if (rIdx !== rowIndex) return row;
        const newRow = [...row];
        newRow[colIndex] = value;
        return newRow;
      });
      return { ...sheet, data: updatedData };
    });

    triggerChange(updatedSheets);
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colIndex: number
  ) => {
    // Check Undo (Ctrl+Z) / Redo (Ctrl+Y or Ctrl+Shift+Z)
    if (e.ctrlKey || e.metaKey) {
      if (e.key === "z" || e.key === "Z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (e.key === "y" || e.key === "Y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === "c" || e.key === "C") {
        // If range is selected (more than 1 cell), copy range as TSV
        if (
          selectionRange &&
          (selectionRange.startRow !== selectionRange.endRow ||
            selectionRange.startCol !== selectionRange.endCol)
        ) {
          copySelection();
        }
        return;
      }
    }

    // Check Delete or Backspace key when range is selected or input is fully selected
    if (e.key === "Delete" || (e.key === "Backspace" && (e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === e.currentTarget.value.length))) {
      if (
        selectionRange &&
        (selectionRange.startRow !== selectionRange.endRow ||
          selectionRange.startCol !== selectionRange.endCol)
      ) {
        e.preventDefault();
        clearSelection();
        return;
      }
    }

    const rowCount = currentData.length;
    const colCount = currentData[0]?.length || 0;

    let targetRow = rowIndex;
    let targetCol = colIndex;

    if (e.key === "Enter") {
      e.preventDefault();
      targetRow = e.shiftKey ? Math.max(0, rowIndex - 1) : Math.min(rowCount - 1, rowIndex + 1);
    } else if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) {
        targetCol = Math.max(0, colIndex - 1);
      } else {
        if (colIndex < colCount - 1) {
          targetCol = colIndex + 1;
        } else if (rowIndex < rowCount - 1) {
          targetRow = rowIndex + 1;
          targetCol = 0;
        }
      }
    } else if (e.key === "ArrowDown" && (e.currentTarget.selectionStart === e.currentTarget.value.length || e.altKey)) {
      if (rowIndex < rowCount - 1) {
        targetRow = rowIndex + 1;
      }
    } else if (e.key === "ArrowUp" && (e.currentTarget.selectionStart === 0 || e.altKey)) {
      if (rowIndex > 0) {
        targetRow = rowIndex - 1;
      }
    }

    if (targetRow !== rowIndex || targetCol !== colIndex) {
      setSelectedCell({ row: targetRow, col: targetCol });
      setSelectionRange({
        startRow: targetRow,
        startCol: targetCol,
        endRow: targetRow,
        endCol: targetCol,
      });
      const ref = cellInputRefs.current.get(`${targetRow}-${targetCol}`);
      ref?.focus();
    }
  };

  const handlePaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    startRow: number,
    startCol: number
  ) => {
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;

    // Parse pasted lines and columns intelligently
    const rows = parsePastedTextToRows(text);
    if (rows.length === 0) return;

    // If single line with single item, let normal input handle
    if (rows.length === 1 && rows[0].length <= 1) {
      return;
    }

    e.preventDefault();

    const pasteRowCount = rows.length;
    const pasteColCount = Math.max(...rows.map((r) => r.length));

    // Expand current sheet if needed to fit pasted content
    const requiredRows = Math.max(currentData.length, startRow + pasteRowCount);
    const requiredCols = Math.max(currentData[0]?.length || 0, startCol + pasteColCount);

    const updatedSheets = sheets.map((sheet, sIdx) => {
      if (sIdx !== validSheetIndex) return sheet;

      const expandedData: string[][] = [];
      for (let r = 0; r < requiredRows; r++) {
        const row = sheet.data[r] ? [...sheet.data[r]] : [];
        while (row.length < requiredCols) row.push("");
        expandedData.push(row);
      }

      for (let r = 0; r < pasteRowCount; r++) {
        for (let c = 0; c < rows[r].length; c++) {
          expandedData[startRow + r][startCol + c] = rows[r][c];
        }
      }

      return { ...sheet, data: expandedData };
    });

    triggerChange(updatedSheets);
  };

  const addRow = () => {
    const colCount = currentData[0]?.length || DEFAULT_COLS;
    const updatedSheets = sheets.map((sheet, sIdx) => {
      if (sIdx !== validSheetIndex) return sheet;
      return {
        ...sheet,
        data: [...sheet.data, new Array(colCount).fill("")],
      };
    });
    triggerChange(updatedSheets);
  };

  const addColumn = () => {
    const updatedSheets = sheets.map((sheet, sIdx) => {
      if (sIdx !== validSheetIndex) return sheet;
      return {
        ...sheet,
        data: sheet.data.map((row) => [...row, ""]),
      };
    });
    triggerChange(updatedSheets);
  };

  const deleteRow = (rIndex: number) => {
    if (currentData.length <= 1) return;
    const updatedSheets = sheets.map((sheet, sIdx) => {
      if (sIdx !== validSheetIndex) return sheet;
      return {
        ...sheet,
        data: sheet.data.filter((_, idx) => idx !== rIndex),
      };
    });
    triggerChange(updatedSheets);
    if (selectedCell && selectedCell.row >= currentData.length - 1) {
      setSelectedCell({ row: Math.max(0, currentData.length - 2), col: selectedCell.col });
    }
  };

  const deleteColumn = (cIndex: number) => {
    if ((currentData[0]?.length || 0) <= 1) return;
    const updatedSheets = sheets.map((sheet, sIdx) => {
      if (sIdx !== validSheetIndex) return sheet;
      return {
        ...sheet,
        data: sheet.data.map((row) => row.filter((_, idx) => idx !== cIndex)),
      };
    });
    triggerChange(updatedSheets);
    if (selectedCell && selectedCell.col >= (currentData[0]?.length || 1) - 1) {
      setSelectedCell({ row: selectedCell.row, col: Math.max(0, (currentData[0]?.length || 2) - 2) });
    }
  };

  const addSheet = () => {
    const newName = `Sheet${sheets.length + 1}`;
    const newSheet: SheetData = {
      name: newName,
      data: createEmptyGrid(),
    };
    const updated = [...sheets, newSheet];
    triggerChange(updated);
    setActiveSheetIndex(updated.length - 1);
  };

  const removeSheet = (index: number) => {
    if (sheets.length <= 1) return;
    const updated = sheets.filter((_, idx) => idx !== index);
    triggerChange(updated);
    if (activeSheetIndex >= updated.length) {
      setActiveSheetIndex(updated.length - 1);
    }
  };

  const startRenameSheet = (index: number) => {
    setEditingSheetNameIdx(index);
    setTempSheetName(sheets[index].name);
  };

  const saveRenameSheet = () => {
    if (editingSheetNameIdx === null) return;
    const trimmed = tempSheetName.trim() || `Sheet${editingSheetNameIdx + 1}`;
    const updated = sheets.map((sheet, idx) =>
      idx === editingSheetNameIdx ? { ...sheet, name: trimmed } : sheet
    );
    triggerChange(updated);
    setEditingSheetNameIdx(null);
  };

  return (
    <div
      className={cn(
        "flex flex-col border border-border rounded-md bg-card overflow-hidden",
        className
      )}
      data-testid="excel-grid-editor"
    >
      {/* Grid Quick Toolbar */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border bg-muted/30 text-xs">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addRow}
            disabled={disabled}
            className="h-7 text-xs gap-1 px-2"
          >
            <Plus className="h-3.5 w-3.5" />
            เพิ่มแถว (Row)
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addColumn}
            disabled={disabled}
            className="h-7 text-xs gap-1 px-2"
          >
            <Plus className="h-3.5 w-3.5" />
            เพิ่มคอลัมน์ (Col)
          </Button>

          <div className="h-4 w-px bg-border mx-1" />

          {/* Undo & Redo buttons */}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleUndo}
            disabled={disabled}
            className="h-7 w-7 p-0 text-foreground hover:bg-muted"
            title="ย้อนกลับ (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleRedo}
            disabled={disabled}
            className="h-7 w-7 p-0 text-foreground hover:bg-muted"
            title="ทำซ้ำ (Ctrl+Y)"
            aria-label="Redo"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </Button>

          {/* Clear range button if multiple cells selected */}
          {selectionRange &&
            (selectionRange.startRow !== selectionRange.endRow ||
              selectionRange.startCol !== selectionRange.endCol) && (
              <>
                <div className="h-4 w-px bg-border mx-1" />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={clearSelection}
                  disabled={disabled}
                  className="h-7 text-xs gap-1 px-2 text-destructive hover:bg-destructive/10"
                  title="ลบข้อมูลในช่องที่คลุมดำ (Delete)"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  ล้างข้อมูลที่คลุมดำ (Delete)
                </Button>
              </>
            )}

          {selectedCell && (
            <>
              <div className="h-4 w-px bg-border mx-1" />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => deleteRow(selectedCell.row)}
                disabled={disabled || currentData.length <= 1}
                className="h-7 text-xs gap-1 px-2 text-destructive hover:text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                ลบแถว {selectedCell.row + 1}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => deleteColumn(selectedCell.col)}
                disabled={disabled || (currentData[0]?.length || 0) <= 1}
                className="h-7 text-xs gap-1 px-2 text-destructive hover:text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                ลบคอลัมน์ {getColumnLabel(selectedCell.col)}
              </Button>
            </>
          )}
        </div>

        <div className="text-[11px] text-muted-foreground flex items-center gap-2">
          {selectedCell ? (
            <span className="font-mono bg-background px-1.5 py-0.5 rounded border border-border">
              {getColumnLabel(selectedCell.col)}
              {selectedCell.row + 1}
            </span>
          ) : (
            <span>คลิกเลือกช่อง หรือ Paste จาก Excel</span>
          )}
        </div>
      </div>

      {/* Spreadsheet Table Viewport */}
      <div
        ref={gridContainerRef}
        className="overflow-auto max-h-[460px] min-h-[280px] bg-background relative select-none"
      >
        <table className="border-collapse table-fixed text-xs min-w-full">
          <thead>
            <tr className="sticky top-0 z-20 bg-muted/80 backdrop-blur">
              {/* Top-left corner */}
              <th className="w-12 h-6 border-b border-r border-border bg-muted/90 text-center text-[10px] text-muted-foreground font-semibold">
                #
              </th>
              {/* Column Headers A, B, C... */}
              {currentData[0]?.map((_, colIdx) => (
                <th
                  key={`col-hdr-${colIdx}`}
                  className={cn(
                    "min-w-[100px] w-28 h-6 border-b border-r border-border bg-muted/90 px-1 text-center font-semibold text-muted-foreground transition-colors",
                    selectedCell?.col === colIdx && "bg-primary/20 text-primary font-bold"
                  )}
                >
                  {getColumnLabel(colIdx)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {currentData.map((row, rowIdx) => (
              <tr key={`row-${rowIdx}`} className="hover:bg-muted/10">
                {/* Row Number 1, 2, 3... */}
                <td
                  className={cn(
                    "w-12 h-6 border-b border-r border-border bg-muted/60 text-center font-mono text-[10px] text-muted-foreground sticky left-0 z-10 select-none",
                    selectedCell?.row === rowIdx && "bg-primary/20 text-primary font-bold"
                  )}
                >
                  {rowIdx + 1}
                </td>

                {/* Cells */}
                {row.map((cellVal, colIdx) => {
                  const isFocused =
                    selectedCell?.row === rowIdx && selectedCell?.col === colIdx;

                  const inRange =
                    selectionRange &&
                    rowIdx >= Math.min(selectionRange.startRow, selectionRange.endRow) &&
                    rowIdx <= Math.max(selectionRange.startRow, selectionRange.endRow) &&
                    colIdx >= Math.min(selectionRange.startCol, selectionRange.endCol) &&
                    colIdx <= Math.max(selectionRange.startCol, selectionRange.endCol);

                  return (
                    <td
                      key={`cell-${rowIdx}-${colIdx}`}
                      onMouseDown={(e) => {
                        // Allow shift+click or mouse drag to select range
                        if (e.shiftKey && selectedCell) {
                          setSelectionRange({
                            startRow: selectedCell.row,
                            startCol: selectedCell.col,
                            endRow: rowIdx,
                            endCol: colIdx,
                          });
                        } else {
                          isMouseDownRef.current = true;
                          setSelectedCell({ row: rowIdx, col: colIdx });
                          setSelectionRange({
                            startRow: rowIdx,
                            startCol: colIdx,
                            endRow: rowIdx,
                            endCol: colIdx,
                          });
                        }
                      }}
                      onMouseEnter={() => {
                        if (isMouseDownRef.current && selectedCell) {
                          setSelectionRange({
                            startRow: selectedCell.row,
                            startCol: selectedCell.col,
                            endRow: rowIdx,
                            endCol: colIdx,
                          });
                        }
                      }}
                      onMouseUp={() => {
                        isMouseDownRef.current = false;
                      }}
                      className={cn(
                        "h-6 p-0 border-b border-r border-border relative transition-colors",
                        inRange && "bg-primary/15",
                        isFocused && "outline outline-2 outline-primary z-10"
                      )}
                    >
                      <input
                        ref={(el) => {
                          if (el) cellInputRefs.current.set(`${rowIdx}-${colIdx}`, el);
                          else cellInputRefs.current.delete(`${rowIdx}-${colIdx}`);
                        }}
                        type="text"
                        disabled={disabled}
                        value={cellVal}
                        onMouseDown={(e) => {
                          if (e.shiftKey && selectedCell) {
                            e.preventDefault();
                            setSelectionRange({
                              startRow: selectedCell.row,
                              startCol: selectedCell.col,
                              endRow: rowIdx,
                              endCol: colIdx,
                            });
                          }
                        }}
                        onFocus={() => {
                          setSelectedCell({ row: rowIdx, col: colIdx });
                          // Only reset range if not dragging/shift-selecting
                          if (!isMouseDownRef.current) {
                            setSelectionRange({
                              startRow: rowIdx,
                              startCol: colIdx,
                              endRow: rowIdx,
                              endCol: colIdx,
                            });
                          }
                        }}
                        onChange={(e) => handleCellChange(rowIdx, colIdx, e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, rowIdx, colIdx)}
                        onPaste={(e) => handlePaste(e, rowIdx, colIdx)}
                        aria-label={`Cell ${getColumnLabel(colIdx)}${rowIdx + 1}`}
                        className="w-full h-full px-1.5 text-xs bg-transparent border-none outline-none text-foreground select-text"
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Multi-Sheet Bottom Navigation */}
      <div className="flex items-center justify-between border-t border-border bg-muted/40 px-2 py-1 text-xs">
        <div className="flex items-center gap-1 overflow-x-auto max-w-[80%] py-0.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={addSheet}
            disabled={disabled}
            className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground shrink-0"
            title="เพิ่มแผ่นงาน (Add Sheet)"
            aria-label="Add Sheet"
          >
            <PlusCircle className="h-4 w-4" />
          </Button>

          {sheets.map((sheet, idx) => {
            const isActive = idx === validSheetIndex;
            const isEditing = editingSheetNameIdx === idx;

            return (
              <div
                key={`sheet-tab-${idx}`}
                className={cn(
                  "flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border transition-colors shrink-0 cursor-pointer",
                  isActive
                    ? "bg-background border-border shadow-xs text-foreground font-semibold"
                    : "bg-muted/60 border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
                onClick={() => {
                  if (!isEditing) setActiveSheetIndex(idx);
                }}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 opacity-70" />

                {isEditing ? (
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="text"
                      value={tempSheetName}
                      autoFocus
                      onChange={(e) => setTempSheetName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveRenameSheet();
                        if (e.key === "Escape") setEditingSheetNameIdx(null);
                      }}
                      className="h-5 w-20 px-1 text-xs bg-background border border-primary rounded text-foreground"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={saveRenameSheet}
                      className="h-5 w-5 p-0"
                    >
                      <Check className="h-3 w-3 text-primary" />
                    </Button>
                  </div>
                ) : (
                  <>
                    <span
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        startRenameSheet(idx);
                      }}
                      title="ดับเบิลคลิกเพื่อเปลี่ยนชื่อชีต"
                    >
                      {sheet.name}
                    </span>

                    {isActive && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startRenameSheet(idx);
                        }}
                        className="opacity-40 hover:opacity-100 p-0.5 ml-0.5"
                        title="เปลี่ยนชื่อชีต"
                        aria-label={`Rename ${sheet.name}`}
                      >
                        <Edit2 className="h-2.5 w-2.5" />
                      </button>
                    )}

                    {sheets.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeSheet(idx);
                        }}
                        className="opacity-40 hover:opacity-100 p-0.5 ml-0.5 text-destructive"
                        title="ลบชีตนี้"
                        aria-label={`Delete ${sheet.name}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        <div className="text-[11px] text-muted-foreground px-2">
          {currentData.length} แถว × {currentData[0]?.length || 0} คอลัมน์
        </div>
      </div>
    </div>
  );
};
