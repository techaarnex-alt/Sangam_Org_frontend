export async function awaitReportFonts() {
  if (!document.fonts) return;
  await Promise.allSettled([
    document.fonts.load('400 14px "Playfair Display"'),
    document.fonts.load('700 14px "Times New Roman"'),
    document.fonts.load('400 13px Arial'),
    document.fonts.load('700 13px Arial'),
  ]);
  await document.fonts.ready;
}
