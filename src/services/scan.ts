import { createWorker, OEM, PSM, type Page, type Worker } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import french from "@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz?url";
import {
  enhancePrint,
  titleImage,
  cropPage,
  type ScanPage,
} from "./scanImages";
import { parseScan } from "./scanText";

async function startReader() {
  const langPath = new URL(".", new URL(french, location.href)).href;
  try {
    return await new Promise<Worker>((resolve, reject) => {
      createWorker("fra", OEM.LSTM_ONLY, {
        workerPath,
        workerBlobURL: false,
        langPath,
        // A Vite dev query can hide the .js suffix used to identify a core file.
        corePath: corePath.endsWith(".js") ? corePath : corePath + "#core.js",
        cacheMethod: "none",
        errorHandler: reject,
      }).then(resolve, reject);
    });
  } catch {
    throw new Error(
      "Moteur de lecture indisponible. Lancez une première analyse avec une connexion.",
    );
  }
}

function readLines(data: Page) {
  return (data.blocks ?? [])
    .flatMap((block) =>
      block.paragraphs.flatMap((paragraph) =>
        paragraph.lines.map((line) => ({
          text: line.text.trim(),
          box: line.bbox,
          indent: line.bbox.x0 - block.bbox.x0,
        })),
      ),
    )
    .filter((line) => line.text);
}

async function pageText(worker: Worker, page: ScanPage, first: boolean) {
  const image = cropPage(page);
  enhancePrint(image);
  const automatic = page.region === "auto";
  await worker.setParameters({
    tessedit_pageseg_mode: automatic ? PSM.AUTO : PSM.SINGLE_BLOCK,
  });
  const { data } = await worker.recognize(
    image,
    { rotateAuto: true },
    { text: true, blocks: true },
  );
  const lines = readLines(data);
  if (!lines.length) return data.text;
  const portions = lines.findIndex((line) =>
    /^(?:pour\s+)?\d+\s*(?:pers|parts|portions)/i.test(line.text),
  );
  // Ignore stray text outside the book above a headline and serving count.
  if (automatic && first && portions > 0) {
    const heading = lines[portions - 1];
    const body = lines[portions].box;
    const { box } = heading;
    if (
      box.y1 - box.y0 > 1.4 * (body.y1 - body.y0) &&
      box.y1 < body.y0 &&
      box.x1 - box.x0 > image.width / 4
    ) {
      lines.splice(0, portions - 1);
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
      const title = await worker.recognize(
        titleImage(image, box, data.rotateRadians ?? 0),
      );
      if (title.data.text.trim() && title.data.confidence >= 60)
        heading.text = title.data.text.trim();
    }
  }
  return lines
    .map(({ text, indent, box }) =>
      indent > (box.y1 - box.y0) * 0.35 ? "  " + text : text,
    )
    .join("\n");
}

export async function scanPages(pages: ScanPage[]) {
  const worker = await startReader();
  try {
    const blocks = [];
    for (const page of pages) {
      const text = await pageText(worker, page, blocks.length === 0);
      if (!text.trim())
        throw new Error(
          "Page " +
            (blocks.length + 1) +
            " illisible. Recadrez-la avant de réessayer.",
        );
      blocks.push({ region: page.region, text });
    }
    return parseScan(blocks);
  } finally {
    await worker.terminate();
  }
}
