/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { toJpeg } from "html-to-image";
import jsPDF from "jspdf";

export interface ExportPdfOptions {
  elementId: string;
  fileName: string;
  reportTitle?: string;
  year?: number;
  orientation?: "portrait" | "landscape";
}

export async function exportElementToPdf(options: ExportPdfOptions): Promise<boolean> {
  const { elementId, fileName, orientation = "portrait" } = options;
  const element = document.getElementById(elementId);
  if (!element) {
    console.error(`Element #${elementId} not found`);
    return false;
  }

  // 1. Add export mode class to adapt layout into executive document format
  element.classList.add("exporting-to-pdf");
  if (orientation === "landscape") {
    element.classList.add("export-landscape");
  } else {
    element.classList.add("export-portrait");
  }

  try {
    // Wait for DOM layout recalculation and chart canvas/SVG re-rendering
    await new Promise((resolve) => setTimeout(resolve, 350));

    // 2. Render high-resolution snapshot using html-to-image (300 DPI clarity)
    const dataUrl = await toJpeg(element, {
      quality: 0.98,
      pixelRatio: 2.2, // Ultra crisp resolution
      backgroundColor: "#ffffff",
      filter: (node) => {
        if (node instanceof HTMLElement) {
          if (
            node.getAttribute("data-html2canvas-ignore") === "true" ||
            node.classList.contains("no-pdf-export") ||
            node.classList.contains("print:hidden")
          ) {
            return false;
          }
        }
        return true;
      },
    });

    // 3. Get image natural dimensions
    const img = new Image();
    img.src = dataUrl;
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
    });

    const imgWidth = img.naturalWidth;
    const imgHeight = img.naturalHeight;

    // 4. Setup jsPDF Document
    const isPortrait = orientation === "portrait";
    const pdf = new jsPDF({
      orientation: isPortrait ? "portrait" : "landscape",
      unit: "mm",
      format: "a4",
      compress: true,
    });

    const pageWidth = isPortrait ? 210 : 297;
    const pageHeight = isPortrait ? 297 : 210;
    const marginX = 8; // 8mm horizontal margin
    const marginY = 8; // 8mm vertical margin

    const printableWidth = pageWidth - marginX * 2;
    const printableHeight = pageHeight - marginY * 2;

    // Scale to fill full width & fit proportionally in single A4 page
    const scale = Math.min(printableWidth / imgWidth, printableHeight / imgHeight);
    const finalWidth = imgWidth * scale;
    const finalHeight = imgHeight * scale;

    // Center precisely on the A4 page
    const posX = (pageWidth - finalWidth) / 2;
    const posY = (pageHeight - finalHeight) / 2;

    pdf.addImage(dataUrl, "JPEG", posX, posY, finalWidth, finalHeight, undefined, "FAST");

    // 5. Trigger download directly
    pdf.save(fileName);
    return true;
  } catch (error) {
    console.error("Export PDF error:", error);
    return false;
  } finally {
    element.classList.remove("exporting-to-pdf");
    element.classList.remove("export-portrait");
    element.classList.remove("export-landscape");
  }
}
