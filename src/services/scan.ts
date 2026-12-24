import { createWorker, OEM, PSM, type Worker } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import french from "@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz?url";
import { cropPage, type ScanPage } from "./scanImages";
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

export async function scanPages(pages: ScanPage[]) {
  const worker = await startReader();
  try {
    const blocks = [];
    for (const page of pages) {
      const image = cropPage(page);
      await worker.setParameters({
        tessedit_pageseg_mode:
          page.region === "auto" ? PSM.AUTO : PSM.SINGLE_BLOCK,
      });
      const { data } = await worker.recognize(image);
      blocks.push({ region: page.region, text: data.text });
    }
    return parseScan(blocks);
  } finally {
    await worker.terminate();
  }
}
