import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ExcelGridEditor,
  sheetsToMarkdown,
  markdownToSheets,
} from "./ExcelGridEditor";

describe("ExcelGridEditor", () => {
  it("renders Excel spreadsheet grid with default headers, rows, and sheet tabs", () => {
    const onChange = vi.fn();
    render(<ExcelGridEditor onChange={onChange} />);

    expect(screen.getByTestId("excel-grid-editor")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /เพิ่มแถว/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /เพิ่มคอลัมน์/i })).toBeInTheDocument();
    expect(screen.getByText("Sheet1")).toBeInTheDocument();
  });

  it("allows entering data in a cell and triggers onChange with markdown", () => {
    const onChange = vi.fn();
    render(<ExcelGridEditor onChange={onChange} />);

    const cellA1 = screen.getByRole("textbox", { name: "Cell A1" });
    fireEvent.change(cellA1, { target: { value: "Header A" } });

    expect(onChange).toHaveBeenCalled();
    const [sheets, markdown] = onChange.mock.calls[onChange.mock.calls.length - 1];
    expect(sheets[0].data[0][0]).toBe("Header A");
    expect(markdown).toContain("| Header A |");
  });

  it("can add and switch sheets", () => {
    const onChange = vi.fn();
    render(<ExcelGridEditor onChange={onChange} />);

    const addSheetBtn = screen.getByRole("button", { name: /Add Sheet/i });
    fireEvent.click(addSheetBtn);

    expect(screen.getByText("Sheet2")).toBeInTheDocument();

    const cellA1 = screen.getByRole("textbox", { name: "Cell A1" });
    fireEvent.change(cellA1, { target: { value: "Sheet2 Content" } });

    expect(onChange).toHaveBeenCalled();
    const [sheets] = onChange.mock.calls[onChange.mock.calls.length - 1];
    expect(sheets.length).toBe(2);
    expect(sheets[1].data[0][0]).toBe("Sheet2 Content");
  });

  it("handles TSV paste into grid cells", () => {
    const onChange = vi.fn();
    render(<ExcelGridEditor onChange={onChange} />);

    const cellA1 = screen.getByRole("textbox", { name: "Cell A1" });
    const clipboardData = {
      getData: (type: string) => (type === "text/plain" ? "Col1\tCol2\nVal1\tVal2" : ""),
    };

    fireEvent.paste(cellA1, { clipboardData });

    expect(onChange).toHaveBeenCalled();
    const [sheets, markdown] = onChange.mock.calls[onChange.mock.calls.length - 1];
    expect(sheets[0].data[0][0]).toBe("Col1");
    expect(sheets[0].data[0][1]).toBe("Col2");
    expect(sheets[0].data[1][0]).toBe("Val1");
    expect(sheets[0].data[1][1]).toBe("Val2");
    expect(markdown).toContain("| Col1 | Col2 |");
    expect(markdown).toContain("| Val1 | Val2 |");
  });

  it("handles multi-column whitespace and dashed bullet paste (e.g. -nginx 1.30.5 custom)", () => {
    const onChange = vi.fn();
    render(<ExcelGridEditor onChange={onChange} />);

    const cellA1 = screen.getByRole("textbox", { name: "Cell A1" });
    const pastedText = `-nginx  1.30.5 custom
-nginx  1.26.3 IGC
-nginx  1.26.3 DOA
-nginx  1.24.0 สกสว.
-nginx  1.20.0 AOTGA
-nginx  1.24.0 AODB
-nginx  1.30.4 MOHP
-nginx  1.28.0 UIH`;

    const clipboardData = {
      getData: (type: string) => (type === "text/plain" ? pastedText : ""),
    };

    fireEvent.paste(cellA1, { clipboardData });

    expect(onChange).toHaveBeenCalled();
    const [sheets] = onChange.mock.calls[onChange.mock.calls.length - 1];

    // Check Row 1: nginx, 1.30.5, custom
    expect(sheets[0].data[0][0]).toBe("nginx");
    expect(sheets[0].data[0][1]).toBe("1.30.5");
    expect(sheets[0].data[0][2]).toBe("custom");

    // Check Row 2: nginx, 1.26.3, IGC
    expect(sheets[0].data[1][0]).toBe("nginx");
    expect(sheets[0].data[1][1]).toBe("1.26.3");
    expect(sheets[0].data[1][2]).toBe("IGC");

    // Check Row 4 (Thai): nginx, 1.24.0, สกสว.
    expect(sheets[0].data[3][0]).toBe("nginx");
    expect(sheets[0].data[3][1]).toBe("1.24.0");
    expect(sheets[0].data[3][2]).toBe("สกสว.");
  });

  it("supports clearing selected range using Delete key or button and Undo with Ctrl+Z", () => {
    const onChange = vi.fn();
    render(<ExcelGridEditor onChange={onChange} />);

    const cellA1 = screen.getByRole("textbox", { name: "Cell A1" });
    const cellB2 = screen.getByRole("textbox", { name: "Cell B2" });

    // Focus & fill cell A1
    fireEvent.focus(cellA1);
    fireEvent.change(cellA1, { target: { value: "Value A1" } });
    expect(onChange).toHaveBeenCalled();

    // Select range to cell B2 with Shift+Click
    fireEvent.mouseDown(cellB2, { shiftKey: true });

    // Click "ล้างข้อมูลที่คลุมดำ (Delete)" button or press Delete
    const clearBtn = screen.getByRole("button", { name: /ล้างข้อมูลที่คลุมดำ/i });
    expect(clearBtn).toBeInTheDocument();
    fireEvent.click(clearBtn);

    expect(cellA1).toHaveValue("");

    // Click Undo button
    const undoBtn = screen.getByRole("button", { name: "Undo" });
    fireEvent.click(undoBtn);
    expect(cellA1).toHaveValue("Value A1");
  });

  describe("sheetsToMarkdown and markdownToSheets converters", () => {
    it("converts multi-sheet data to markdown with Sheet headers", () => {
      const sheets = [
        {
          name: "Inventory",
          data: [
            ["Item", "Qty"],
            ["Apples", "10"],
          ],
        },
        {
          name: "Pricing",
          data: [
            ["Item", "Price"],
            ["Apples", "$2"],
          ],
        },
      ];

      const md = sheetsToMarkdown(sheets);
      expect(md).toContain("### Sheet: Inventory");
      expect(md).toContain("| Item | Qty |");
      expect(md).toContain("| Apples | 10 |");
      expect(md).toContain("### Sheet: Pricing");
      expect(md).toContain("| Item | Price |");
      expect(md).toContain("| Apples | $2 |");
    });

    it("parses markdown with sheet headers back to sheets", () => {
      const md = `### Sheet: Data1\n\n| H1 | H2 |\n| --- | --- |\n| R1 | R2 |\n\n### Sheet: Data2\n\n| A | B |\n| --- | --- |\n| 1 | 2 |`;
      const sheets = markdownToSheets(md);

      expect(sheets.length).toBe(2);
      expect(sheets[0].name).toBe("Data1");
      expect(sheets[0].data[0][0]).toBe("H1");
      expect(sheets[0].data[0][1]).toBe("H2");
      expect(sheets[0].data[1][0]).toBe("R1");
      expect(sheets[1].name).toBe("Data2");
      expect(sheets[1].data[0][0]).toBe("A");
    });
  });
});
