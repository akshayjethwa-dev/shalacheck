declare module "read-excel-file/browser" {
  export type ExcelCellValue =
    | string
    | number
    | boolean
    | Date
    | null
    | undefined;
  export type ExcelRow = ExcelCellValue[];
  export type ExcelSheetData = ExcelRow[];

  export function readSheet(
    input: File | Blob | ArrayBuffer,
    sheet?: number | string
  ): Promise<ExcelSheetData>;
}
