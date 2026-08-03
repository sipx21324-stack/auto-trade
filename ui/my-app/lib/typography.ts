/** Display font class by document direction. */
export function headingFontClass(dir: "rtl" | "ltr"): string {
  return dir === "rtl" ? "font-fa-display" : "font-latin-display";
}
