export async function awaitReportFonts() {
  if (document.fonts) {
    await Promise.allSettled([
      document.fonts.load('400 14px "Playfair Display"'),
      document.fonts.load('700 14px "Times New Roman"'),
      document.fonts.load('400 13px Arial'),
      document.fonts.load('700 13px Arial'),
    ]);
    await document.fonts.ready;
  }
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) =>
      window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)),
    );
    if (!document.querySelector('[data-rich-ready="false"]')) break;
  }
}
